# ApplyMate issues log

Every bug or problem found, what caused it, how it was fixed and how the fix
was proved. Newest last. Use it to trace a problem back when it shows up again.

**How to add an entry**
- Use the next number (I-0xx).
- Fill in every field. "Proof" is a test name or a real command output.
- Follow [debugging.md](debugging.md) to find the cause.
- Record any design choice made along the way in
  [decisions.md](decisions.md).

Status values: **Fixed**, **Worked around** (a smaller safe fix; the bigger
change is listed), **Open**.

## Summary

| ID | Date | Area | Problem | Status |
| --- | --- | --- | --- | --- |
| I-001 | 24 Dec | Sources | Himalayas stopped paging too early | Fixed |
| I-002 | 24 Dec | Sources | Lever jobs saved without requirements | Fixed |
| I-003 | 24 Dec | Filters | Role filter missed real backend roles | Fixed |
| I-004 | 24 Dec | Filters | AI-trainer gigs passed as AI roles | Fixed |
| I-005 | 24 Dec | Filters | Company boards kept "Remote - US", dropped India | Fixed |
| I-006 | 24 Dec | Naming | App renamed ApplyWise by mistake | Fixed |
| I-007 | 24 Dec | Data | Host `pg_dump` cannot dump the database | Worked around |
| I-008 | 25 Dec | UI | Sidebar scrolled away with the page | Fixed |
| I-009 | 25 Dec | Video Q&A | Video probe failed on valid files | Fixed |
| I-010 | 25 Dec | Video Q&A | Answer options shown as "A. A. fs" | Fixed |
| I-011 | 25 Dec | Build | Type errors from stale route types | Fixed |
| I-012 | 25 Dec | Build | Lint error: state set inside an effect | Fixed |
| I-013 | 25 Dec | Tests | Strict-mode failures from hidden pages | Fixed |
| I-014 | 28 Dec | Resume | Upload looked like nothing happened | Fixed |
| I-015 | 28 Dec | UI | Label pills unreadable in dark mode | Fixed |
| I-016 | 28 Dec | Jobs list | Jobs hidden during the whole Refresh | Fixed |
| I-017 | 28 Dec | Jobs list | List could wait forever (no time limit) | Fixed |
| I-018 | 28 Dec | Jobs list | **Root cause:** "Finding jobs…" never ends | Fixed |
| I-019 | 28 Dec | Tests | Himalayas test failed as days passed | Fixed |
| I-020 | 28 Dec | Git | Repo would commit with the work email | Fixed |
| I-021 | 28 Dec | Build | Stale caches could hide problems | Fixed |
| I-022 | 28 Dec | Tooling | Shell ran text inside a heredoc | Fixed |
| I-023 | 28 Dec | UI | Raw source ids shown ("lever:gohighlevel") | Fixed |
| I-024 | 28 Dec | UI | Four screens had no sidebar or dark mode | Fixed |
| I-025 | 28 Dec | UI | Resume text bold; browser file picker | Fixed |
| I-026 | 28 Dec | Accessibility | Colours below WCAG AA contrast | Fixed |
| I-027 | 28 Dec | UI | Phones: only the current page in the menu | Fixed |
| I-028 | 28 Dec | UI | Tablets: theme button was an empty box | Fixed |
| I-029 | 28 Dec | UI | Video Q&A buttons invisible in dark mode | Fixed |
| I-030 | 28 Dec | UI | Lists lost their bullets and numbers | Fixed |
| I-033 | 28 Dec | Jobs list | Tab stuck on "Finding jobs…" (wrong diagnosis, see I-034) | Replaced |
| I-034 | 28 Dec | Jobs list | **Root cause:** app opened at 127.0.0.1 never starts | Fixed |
| I-035 | 28 Dec | UI | Selects used the browser's default arrow; dark arrow tiled | Fixed |
| I-036 | 28 Dec | UI | Phones: page row scrolled sideways, half the pages hidden | Fixed |
| I-037 | 28 Dec | UI | Dashboard toolbar stayed white in dark mode | Fixed |
| I-038 | 28 Dec | Tests | Arbeitnow test failed as days passed | Fixed |
| I-039 | 28 Dec | UI | Icons were text symbols; logo was plain "AM" text | Fixed |
| I-040 | 28 Dec | Build | A stray `}` in CSS broke every page for a few minutes | Fixed |
| I-054 | 29 Dec | Deploy | Vercel backend 500: Neon had no tables; @napi-rs/canvas not bundled | Fixed |
| I-055 | 29 Dec | Deploy | Vercel: compressed backend answers unreadable through /api (JSON error on Profile) | Fixed |
| I-057 | 30 Dec | UI | Phones and tablets: long text ran out of boxes; grids left one card alone | Fixed |
| I-058 | 30 Dec | UI | Applications card overflowed at 901-940 px (sidebar shown, little room) | Fixed |
| I-056 | 30 Dec | Build | After deleting a page, `next build` failed on an old `.next/types` | Fixed |
| I-031 | 24 Dec | Matching | Match lists skills not in the resume | Open |
| I-032 | 24 Dec | Matching | Junior and fresher roles ranked in | Open |

## Details

### I-001 · Himalayas stopped paging too early
- **Symptom:** Only 43 target jobs were saved from Himalayas.
- **Cause:** Paging stopped at the first page where every job was older than
  7 days. But Himalayas `sort=recent` is not in date order, so newer jobs were
  on later pages.
- **Fix:** Himalayas pages until it gets an empty page (cap 60, about 1
  request a second). See D-006.
- **Proof:** 75 target jobs saved after the fix, compared with 43 before.
  Tests in `backend/src/sources/himalayas`.

### I-002 · Lever jobs saved without requirements
- **Symptom:** Lever jobs showed only the company intro.
- **Cause:** Lever puts requirements in `lists` and `additional`, not in
  `description`.
- **Fix:** Text = `description` + `lists` + `additional`.
- **Proof:** `backend/src/sources/company-boards/company-boards.spec.ts`.

### I-003 · Role filter missed real backend roles
- **Symptom:** Node and backend jobs were dropped.
- **Cause:** The filter ignored tags, and missed "Express.js", "Tech Lead",
  "SDE" and a capital "Node".
- **Fix:** Match on title and tags, case-insensitively, with the missing
  terms added.
- **Proof:** `backend/src/jobs/role-filter.spec.ts`.

### I-004 · AI-trainer gigs passed as AI roles
- **Symptom:** "Train AI models" freelance gigs appeared as AI backend jobs.
- **Fix:** The role filter rejects AI-trainer gigs.
- **Proof:** `backend/src/jobs/role-filter.spec.ts`.

### I-005 · Company boards kept "Remote - US" but dropped India jobs
- **Fix:** Board location rule: keep UAE, India, or remote open to India.
  Drop remote roles limited to another country.
- **Proof:** `backend/src/sources/location-filter.spec.ts` and
  `company-boards.spec.ts`.

### I-006 · App renamed ApplyWise by mistake
- **Fix:** The name was changed back to ApplyMate. Settings saved under the
  old `applywise-` keys move to `applymate-` (`migrateOldKeys` in
  `app/lib/local-store.ts`). See D-011.

### I-007 · Host `pg_dump` cannot dump the database
- **Cause:** The host has pg_dump 16 and the server runs Postgres 17.
- **Workaround:** Run `pg_dump` inside the container (command in CLAUDE.md,
  Data rules).

### I-008 · Sidebar scrolled away with the page
- **Cause:** The page wrapper used `overflow: hidden`, which stops
  `position: sticky` working.
- **Fix:** `overflow: clip` on `.light-shell` and `.dark-shell`.
- **Proof:** The Playwright test "keeps the sidebar in place while the page
  scrolls" failed on the old CSS (sidebar at y = -471) and passes now.

### I-009 · Video probe failed on valid files
- **Cause:** The ffmpeg output was cut short, so the "Video:" line was lost.
- **Fix:** `VideoReadError` keeps the whole ffmpeg log, and the probe reads
  from it.
- **Proof:** `frame-extractor` unit tests.

### I-010 · Answer options shown as "A. A. fs"
- **Cause:** The vision model kept the "A." labels, and the page added its
  own.
- **Fix:** `cleanOptions` removes the labels, but only when every option has
  one.
- **Proof:** `question-merge.spec.ts`.

### I-011 · Type errors from stale route types
- **Symptom:** TS2344 errors on `LayoutProps` after adding routes.
- **Cause:** The `.next/types` folder was stale.
- **Fix:** Run `npx next typegen`, and the same for `.next-e2e`. Listed as a
  trap in debugging.md.

### I-012 · Lint error: state set inside an effect
- **Fix:** The Video Q&A first load moved into a `fetchList()` helper.

### I-013 · Strict-mode failures from hidden pages
- **Cause:** Next 16 keeps the page you just left mounted but hidden
  (Activity), so a test could find two `main` elements.
- **Fix:** Use `.filter({ visible: true })` in the test. This keeps the test's
  meaning. Listed as a trap in debugging.md.

### I-014 · Resume upload looked like nothing happened
- **Symptoms:**
  - The result, including any error, was shown under the 24-line text box, so
    it was off screen.
  - Picking the same file twice did nothing.
  - Some PDFs and DOCX files were refused.
- **Causes:**
  - The message was in the wrong place.
  - The input value was not cleared after a pick.
  - The browser sometimes sends `application/octet-stream` as the file type.
  - The PDF header did not always start at byte 0.
- **Fixes:**
  - The message now shows under the upload box.
  - The input is cleared after each pick.
  - The server judges a generic file type by the file name and contents.
  - The PDF header may start anywhere in the first 1024 bytes.
- **Proof:** `e2e/resume.spec.ts` ("shows the upload result right under the
  upload box, on screen") and `backend/test/app-uploads.e2e-spec.ts`.

### I-015 · Label pills unreadable in dark mode
- **Cause:** The pills have pale backgrounds but took the light text colour
  of the dark theme.
- **Fix:** `.dark-shell .trust, .score-pill, .app-status-pill { color: #17231f }`.

### I-016 · Jobs hidden during the whole Refresh
- **Symptom:** Matches and Discover showed only "Finding jobs…" for 6–8
  minutes.
- **Cause:** The loading state also covered `refreshing`.
- **Fix:** Saved jobs stay visible with a "Refreshing all sources…" note. The
  list reloads when the refresh ends. See D-013.
- **Proof:** Playwright test in `home.spec.ts`.

### I-017 · List could wait forever (no time limit)
- **Fix:** The request stops after 15 s and shows a clear message and a Retry
  button. See D-014.
- **Proof:** Playwright test using `jobsDelayMs`.

### I-018 · Root cause: "Finding jobs…" never ends
- **Symptom:** After visiting several jobs, Discover and Matches kept loading
  forever.
- **Cause:**
  - Each job page asks for an AI score (`POST /jobs/:id/score`), and that
    request can stay open for a minute or more.
  - It was not cancelled when you left the page.
  - Chrome allows only 6 open connections to one server. After about 6 job
    visits all 6 were in use, so the job list request waited in Chrome's
    queue.
- **Fix:**
  - `AbortController` cancels the score request when the match panel
    unmounts.
  - The job list uses `AbortSignal.any([cancel, timeout])`.
  - See D-015 and D-016.
- **Proof:** `e2e/connection-limit.spec.ts` failed before the fix (6 open
  score requests) and passed after (3 of 3 repeats). Full write-up:
  debugging.md, "Case study".

### I-019 · Himalayas test failed as days passed
- **Cause:** The test used the real clock, but its fixture has fixed dates.
- **Fix:** Pin the clock with
  `vi.useFakeTimers({ now: 2026-12-22, toFake: ['Date'] })`. See D-017.

### I-020 · Repo would commit with the work email
- **Cause:** The global git config is the work account (`@agileoccmed.com`).
  A local user name was added, then removed at the user's request.
- **Fix:** `.git/hooks/pre-commit` refuses commits with no email or a work
  email. The global config is not changed. See D-018.

### I-021 · Stale caches could hide problems
- **Fix (28 Dec):** Clean rebuild:
  - Deleted `dist`, `node_modules`, `*.tsbuildinfo`, `.next`, `.next-e2e`
    and `test-results`.
  - Ran `npm ci` from the lock files.
  - Ran `prisma generate`.
  - Rebuilt everything.
- **Proof:** Backend tsc clean, 273 unit and 42 e2e tests passed, Playwright
  51 passed. See D-022.

### I-022 · Shell ran text inside a heredoc
- **Cause:** An unquoted `<<EOF` ran backtick text as a command (harmless
  `git config --local` output).
- **Fix:** Always quote it as `<<'EOF'` when the text has backticks. Listed as
  a trap in debugging.md.

### I-023 · Raw source ids shown ("lever:gohighlevel")
- **Fix:** `sourceLabel()` in `app/lib/sources.ts` gives "Lever",
  "Remote OK", "We Work Remotely", and so on. It is used on dashboard cards
  and on the job page ("View on Lever"). The raw id stays in the `title`
  tooltip. Manual jobs show "Open the saved link".

### I-024 · Four screens had no sidebar or dark mode
- **Symptom:** Resume, Applications, Add job and Video Q&A "look way worse"
  than the dashboard.
  - They had their own frame with a "← ApplyMate" link, no sidebar, and
    always a light theme.
  - They used browser-default selects and file inputs.
  - The overdue row stayed light pink in dark mode.
- **Fix:** All screens now use `AppShell` and `PageHeader`, with cards,
  buttons, fields and notices from the design system. See D-019 and
  [design-system.md](design-system.md).
- **Proof:** `e2e/design.spec.ts` (every screen: sidebar, one h1, dark cards)
  and screenshots in light, dark and 390 px.

### I-025 · Resume text bold; browser file picker
- **Cause:** The textarea took `font-weight: 800` from its label.
- **Fix:**
  - Editable text is regular weight.
  - The new `Dropzone` keeps the real file input (hidden but focusable) and
    supports drag and drop.
- **Proof:** `design.spec.ts` ("a resume dropped onto the box uploads like a
  picked file", "file pickers … stay keyboard reachable").

### I-026 · Colours below WCAG AA contrast
- **Measured:**
  - Muted text #68766f on the page: 4.46:1, needs 4.5:1.
  - Coral title word #ef8068: 2.47:1, needs 3:1 for large text.
  - Input borders #dde4dd: about 1.3:1, needs 3:1 for controls.
- **Fix:** Muted #5d6b64 (5.24:1), coral #d65f43 (3.53:1), input borders
  #7f8f86 (3.40:1).

### I-027 · Phones: only the current page in the menu
- **Cause:** `.nav-item:not(.active) { display: none }` at 620 px or less,
  so there was no way to reach other pages.
- **Fix:** A sideways-scrolling row of tabs for all six pages. The current
  tab is scrolled into view.
- **Proof:** `design.spec.ts` ("on a phone every page is reachable and
  nothing scrolls sideways").

### I-028 · Tablets: theme button was an empty box
- **Cause:** `font-size: 0` on the button hid its icon as well as its text.
- **Fix:** The icon keeps 16 px.

### I-029 · Video Q&A buttons invisible in dark mode
- **Cause:** An old `.vqa-actions button { color: var(--ink) }` rule beat the
  new button colours.
- **Fix:** The old rule was removed. Found in the after screenshots.

### I-030 · Lists lost their bullets and numbers
- **Cause:** The Tailwind reset sets `list-style: none`.
- **Fix:** Content lists (`.detail-list`, notices, job descriptions) get
  their markers back.

### I-031 · Match lists skills not in the resume (open)
- **Next step:** Keep only matched skills that appear in the resume text.

### I-032 · Junior and fresher roles ranked in (open)
- **Next step:** Add a seniority rule before embedding ranking.

### I-033 · Tab stuck on "Finding jobs…" after a server restart

> **Wrong diagnosis.** Reloading did not help. The real cause is I-034.
> The evidence was right: the tab had no dev connection. But the reason was
> the address, not the restart. All the tests used `localhost` and never
> `127.0.0.1`. The reload hint added here stays, because it helps for any
> page whose scripts do not run.
- **Symptom:** Matches showed "Finding jobs…", "Checking local AI…" and "–"
  for every count, and never changed.
- **Evidence:**
  - The backend answered `/jobs` in 0.01 s.
  - A fresh tab in the same Chrome loaded 7 jobs, and 14 sidebar navigations
    in a script never got stuck.
  - The frontend had only one open dev connection (HMR socket), and that was
    the test tab. The user's tab was not connected.
- **Cause:**
  - The frontend was stopped, its `.next` folder deleted and the server
    restarted (the clean rebuild, I-021) while the tab was open.
  - The tab's JavaScript was cut off and never replaced, so it showed only
    the server's first-draw HTML, whose values are placeholders.
  - The 15 s limit (D-014) could not help, because it also runs in
    JavaScript.
- **Fix:**
  - For the user: reload the tab.
  - In code: the loading card and the first-draw screen now show "Still
    loading? Reload the page…" after 20 s. This is pure CSS, so it works with
    no JavaScript.
  - Cancelled `/jobs` requests in the backend log are expected: the dev
    server runs each effect twice, and the first request is cancelled.
- **Proof:** Playwright "the loading card tells the user to reload after 20
  seconds" (JavaScript turned off). Playwright 60 passed.

### I-034 · Root cause: app opened at 127.0.0.1 never starts
- **Symptom:** Still "Finding jobs…" after reloading (I-033).
- **Evidence:**
  - The frontend log showed more than a dozen reloads of `/?sort=match`, all
    200 in about 35 ms.
  - There was no `/jobs` request at the backend and no dev connection from
    the user's tab.
  - The dev log said: `Blocked cross-origin request to Next.js dev resource
    /_next/hmr from "127.0.0.1"`.
- **Reproduced:** `localhost:3001` showed 7 jobs. `127.0.0.1:3001` stayed
  stuck, with "WebSocket … /_next/hmr failed".
- **Cause:**
  1. Next 16 blocks dev resources for any host it was not told about, so the
     page's code never started.
  2. Behind that, the backend CORS allowed only `http://localhost:3001`, so
     API replies to a `127.0.0.1` page would also have been blocked.
- **Fix:**
  - `allowedDevOrigins: ['127.0.0.1']` in `next.config.ts`.
  - The backend CORS default is now `localhost:3001` and `127.0.0.1:3001`
    (`src/common/cors.ts`).
- **Proof:**
  - `cors.spec.ts`.
  - The backend answers `Origin: http://127.0.0.1:3001` with
    `Access-Control-Allow-Origin: http://127.0.0.1:3001`.
  - All five pages load on both hosts (7 jobs, 0 console errors).
  - No "Blocked cross-origin" line in the dev log after the restart.

### I-035 · Selects used the browser's default arrow; dark arrow tiled
- **Symptom:** The Status select had the native arrow pressed against the
  right edge and a heavy border, so it did not match the rest of the app.
- **Cause:**
  - `.input` did not style `select`, so the browser's default look was used.
  - When a custom arrow was added, `.dark-shell .input { background: … }`
    (a shorthand) reset `background-repeat`, so the arrow tiled across the box
    in dark mode.
- **Fix:**
  - `select.input` has `appearance: none`, its own chevron (one per theme),
    42 px right padding and weight 600.
  - Every `.input` gets a hover and focus ring.
  - The date picker icon was softened.
  - The dark rule now sets only `background-color`.
- **Proof:** `design.spec.ts` ("selects use the ApplyMate arrow…") checks
  `appearance`, `background-repeat` and padding in both themes. Screenshots
  in light and dark.

### I-036 · Phones: page row scrolled sideways, half the pages hidden
- **Evidence:** An audit at 390 px found the tab row was 622 px wide inside
  358 px, with a hidden scrollbar.
- **Fix:** A fixed bottom tab bar with all six pages (icon and short label;
  Applications shows "Tracker"). The brand bar with the theme button stays
  on top.
- **Trap found:** `backdrop-filter` on the sidebar made it the containing
  block of the fixed bar, so the bar appeared at the top. Removed.
- **Also checked:** Back from a job returns to the same scroll position on
  phone and desktop (card 2 and card 5, exact). An earlier "wrong position"
  reading came from the test script: Playwright scrolls a link into view
  before clicking it.
- **Proof:** `design.spec.ts`: the bar's bottom edge is at 844, it has no
  sideways scroll and it shows 6 icons.

### I-037 · Dashboard toolbar stayed white in dark mode
- **Cause:** `.ai-toolbar` had no dark override (`var(--card)` is white).
- **Fix:** Dark surface, border and text, and `color-scheme: dark` on its
  selects.

### I-038 · Arbeitnow test failed as days passed
- **Cause:** The newest fixture job is from 21 Dec 13:30 UTC. The source
  keeps 7 days by the real clock, so from 28 Dec 13:30 UTC it returned 0
  jobs. This is the same trap as I-019.
- **Fix:** Pin "now" to 22 Dec 2026 in that test.
- **Proof:** All 275 unit tests pass with `Date.now()` moved 8 days ahead.
  This is a partial check: it does not move `new Date()`.

### I-039 · Icons were text symbols; logo was plain "AM" text
- **Cause:** The icons were text symbols (⌁ ♢ ⌑ ▤ ◎ ◆ ↗ ↻ ⇪), which each
  font draws differently.
- **Fix:**
  - Lucide SVG icons everywhere (D-026).
  - A new logo: an "A" peak with a check badge (D-027), in the sidebar, the
    tab icon, the app icons and the share images.
  - The old files are kept in the scratchpad (`old-icons/`).
- **Proof:** `design.spec.ts` ("every screen uses the ApplyMate logo and SVG
  icons, never text symbols").

### I-040 · A stray `}` in CSS broke every page for a few minutes
- **Cause:** A scripted edit of `design-system.css` left an extra closing
  brace. The dev server answered with a 500 for the stylesheet, and the page
  showed no jobs.
- **Fix:** Removed the brace, checked the braces balance, and confirmed every
  rule was still there.
- **Lesson:** After scripted CSS edits, load a page and check for
  `pageerror` before moving on. A production build also catches it.


### I-041 · Four high-severity advisories in Prisma's tooling
- **Seen:** `npm audit --omit=dev` showed 4 high advisories in `prisma`,
  `@prisma/config`, `effect` and `mysql2`.
- **Wrong first belief:** that the affected range ended at 7.10.0. After the
  upgrade to 7.10.1, the audit still listed it (range up to 7.11.0-dev).
- **Cause:** The Prisma command-line tool pins `effect` 3.20.0 (a regex
  slowdown) and `mysql2` 3.24.4 (MySQL only; ApplyMate uses Postgres).
- **Fix:**
  - Prisma 7.10.1 with npm `overrides`: `effect` 3.22.6, `mysql2` 3.27.0.
  - `npm audit --omit=dev`: 0.
  - Migrations, every route and pgvector ranking checked against the real
    database; row counts were unchanged.
  - Decision D-030.

### I-042 · Uploads over 10 MB were cut through the /api rewrite
- **Seen:** A 120 MB upload through `/api` never finished. The Next log
  said: "Request body exceeded 10MB for /api/video-qa. Only the first 10MB
  will be available".
- **Cause:** For every rewritten request, Next copies the body into memory
  (`getCloneableBody`, limit `proxyClientMaxBodySize`, default 10 MB). This
  happens even with no `proxy.ts`. Raising the limit would hold a 1 GB
  recording in memory.
- **Fix:** A streaming route handler, `app/api/[...path]/route.ts`
  (D-033).
  - A 1 GB upload arrived whole (1,073,742,020 bytes, with the form
    headers); Next used 237 MB of memory.
  - A 40 s call finished.
  - Redirects and two cookies passed through unchanged.

### I-043 · Theme button off screen in short windows
- **Seen:** `home.spec.ts` "keeps the sidebar in place" failed after the
  signed-in email and Sign out were added.
- **Cause:** In a 420 px tall window the sidebar was already 484 px tall;
  only 12 px of the theme button showed, which was enough for the test.
  The new row pushed it out completely.
- **Fix:** Theme and Sign out share one row. Windows up to 560 px tall get
  a compact sidebar (less spacing, targets still 44 px, the email hides and
  stays in the Sign out tooltip). Screenshots at 420 px, full height, tablet
  and 390 px.

### I-044 · Docker build: prisma generate needs DATABASE_URL
- **Seen:** `PrismaConfigEnvError: Cannot resolve environment variable:
  DATABASE_URL` during `docker compose build`.
- **Cause:** Prisma 7 reads `prisma.config.ts` for every command,
  `generate` too, and `env()` throws when the variable is missing.
- **Fix:** The build step gives `generate` a placeholder URL (it never
  connects). The config stays strict, so a missing URL at run time is still
  an error.

### I-045 · Module tests got 401 after adding users
- **Seen:** 30 backend e2e tests failed with `expected 200, got 401` after
  Part 1 (users), and the full-app tests failed with
  `Cannot read properties of undefined (reading 'upsert')`.
- **Cause:** tests that load one module have no global auth guard, so no one
  sets the request's user and `@CurrentUser()` refuses, as it should. The
  full-app tests' fake database had no `users` table for the start-up upsert
  of the `local` user.
- **Fix:** test-only helpers. `test/helpers/test-user.ts` (`actAsUsers`)
  does what the guard does in local mode, and the `x-test-user` header acts
  as another person. The app never reads that header. `test/helpers/fake-users.ts`
  adds a users table. `@CurrentUser()` stays strict. New tests check that a
  second user cannot see or change the first user's resume, applications,
  pasted jobs or recordings.


### I-046 · Duplicate check could hide a shared job behind a private pasted job
- **Seen:** found while reviewing Part 1 code; live impact 0 rows.
- **Cause:** the cross-source duplicate check compared every job, pasted
  ones too. If a person pasted a job that a source also fetched, the shared
  copy could be marked as a duplicate of the private one, and then nobody
  else saw it.
- **Fix:** `DuplicatesService` compares shared jobs only, and clears
  `duplicateOfId` on any pasted job. `duplicates.service.spec.ts` (3 tests)
  failed 2 of 3 before the fix and passes after.

### I-047 · After setting up the profile, the page asked for sent the person back to Profile
- **Seen:** Playwright "after setup the person goes back to the page they
  asked for" failed: open `/applications` as a new account, get sent to
  `/profile?welcome=1&next=%2Fapplications`, press Save. The page stayed on
  Profile with the button stuck on "busy".
- **Evidence:** the trace shows `/applications`, then `/profile`, then
  `/applications`, then `/profile` again. The second visit to Applications
  did happen, and was redirected straight back.
- **Cause:** with `cacheComponents`, Next 16 keeps recently visited pages
  alive (React Activity) with their state. The Applications page still held
  the auth it read before the save (`onboarded: false`), and the redirect
  effect ran with it before a fresh read. The profile page stayed mounted
  (same route), so its "busy" state remained.
- **Fix:** before it redirects, AppShell reads the shared auth cache again
  (`fetchAuth()`), which `markOnboarded()` has updated. The test failed
  before and passes after; full suite 84/84.

### I-048 · With no daily limit, an empty answer from the database counted as "at the limit"
- **Seen:** found by the new `free-cloud-ai.spec.ts` before release: the
  local user (never limited) got `{ ok: false, limit: 0 }` when the counting
  query returned no row.
- **Cause:** `take()` decided "at the limit" from "no row returned", which
  is only right for the limited query.
- **Fix:** with no limit the call is always allowed. The test failed before
  and passes after.

### I-049 · Serverless "Score top 20" waited up to 15 s before the first job
- **Seen:** the new Playwright test "Score top 20 asks for each job in turn"
  scored 1 of 2 jobs in 15 s.
- **Cause:** the page checks the AI status every 15 s when idle. After
  "Score top 20" it only marked itself as running; the next check, which
  asks for the first step, came at the old timer.
- **Fix:** the page checks at once after "Score top 20", with a guard so two
  checks never run side by side. The test failed before and passes after.

### I-050 · Himalayas: "all searches failed" compared with the default search list
- **Seen:** while splitting Himalayas into one search per step.
- **Cause:** the source threw only when the number of failures equalled the
  default search count (7), not the searches it ran. With one search per
  step, or other role families, a total failure came back as an empty list.
- **Fix:** compares with the searches it actually ran. A failure is still
  reported per search in the refresh result either way.

### I-051 · Browser Video Q&A: an upload right after the page opened went to the server
- **Seen:** the new Playwright test sometimes uploaded the recording as a
  file on a serverless backend (refused there).
- **Cause:** the page learned "work in the browser" from `/ai/status`
  after it opened; an upload chosen before that answer took the old path.
- **Fix:** the upload waits for the same (cached) status request before it
  picks a path. The test passes every time now.

### I-052 · Browser Video Q&A: a red screen and a blue screen counted as the same
- **Seen:** the new test with a recording that is red, then blue, kept one
  frame instead of two (`[0]` instead of `[0, 2]`).
- **Cause:** frames were compared as greys, `(R + G + B) / 3`. Pure red and
  pure blue are both 85, so the change was 0. Real screens can differ the
  same way (a colour change with the same brightness).
- **Fix:** each colour channel is compared on its own. The test failed
  before and passes after (6/6 Video Q&A tests, 97/97 in all).

### I-053 · After the install script, every page answered 500 "Cannot find module"
- **Seen:** while testing `install-local.sh` on this Mac, the running
  frontend dev server answered 500 on every page: "Cannot find module
  …/@tailwindcss/turbopack/dist/index.js". The file existed and Node could
  resolve it.
- **Cause:** `npm ci` deletes and refills `node_modules`. The dev server
  was running and cached the "not found" in its dev cache (`.next/dev`).
  A restart alone kept the error.
- **Fix:** stopped the dev server, deleted `.next/dev` (build output),
  started it again: all pages 200. The script now refuses to run while
  something listens on ports 3001 or 3004 (checked: "Stopped: something is
  running on port 3001"), and the guide lists the clean-up step.

### I-054 · Vercel backend: every request 500 FUNCTION_INVOCATION_FAILED
- **Seen (29 Dec 2026, first Vercel deploy):** `apply-mate-fjfk.vercel.app`
  answered 500 on `/` and `/health`.
- **Cause 1:** the new Neon database had no tables; startup failed with
  "The table `public.users` does not exist". Fixed by running the 17
  migrations on Neon (`prisma migrate deploy` with the direct string; empty
  start). Proved by running `api/index.mjs` locally with `VERCEL=1`,
  production and the Vercel settings: 500 before, `/health 200` after.
- **Cause 2 (Vercel runtime log):** `Cannot find module '@napi-rs/canvas'`,
  then `ReferenceError: DOMMatrix is not defined` from
  `pdfjs-dist/legacy/build/pdf.mjs`, process exit 1. `pdf-parse` loads
  `pdfjs-dist`, which loads `@napi-rs/canvas` by a computed name, so
  Vercel's file tracer left it out (`@vercel/nft` trace: pdfjs-dist 1 file,
  @napi-rs 0). Reproduced locally by hiding `node_modules/@napi-rs`: same
  error. 
- **Fix:** `backend/vercel.json` `includeFiles` now also takes
  `node_modules/@napi-rs/**` (canvas and its per-platform binary). Test
  `src/vercel-config.spec.ts` failed before, passes after; backend 381
  unit tests pass. Live after deploying `862a7d0`: backend `/health` 200
  `{"status":"ok","database":"connected"}`, frontend `/api/health` 200,
  Google sign-in redirects with the right callback address.
- **Also seen:** the Vercel projects were linked to another repo
  (`apply_mate`). After reconnecting them to `Hiral1298/ApplyMate`,
  **Redeploy** still built the old repo commit; a new production
  deployment from `ApplyMate` `main` was needed.

### I-055 · Vercel: profile page "Unexpected non-whitespace character after JSON"
- **Seen (29 Dec 2026):** after the first sign-in on Vercel, `/profile`
  showed "Unexpected non-whitespace character after JSON at position 1".
  The backend log said `GET /profile 200`.
- **Cause:** the `/api` forwarder (`frontend/app/api/[...path]/route.ts`)
  passed the browser's `Accept-Encoding` to the backend. Vercel then sent
  larger backend answers as brotli; the forwarder copied them on, and Next
  compressed the body again under one `Content-Encoding` label. The
  browser removed one layer and got unreadable bytes. Small answers (under
  about 1 KB, such as `/auth/me`) came uncompressed, so they worked.
- **Proof:** reproduced locally with a fake backend that compresses like
  Vercel: the response came back `Content-Encoding: gzip` around brotli
  bytes. New `e2e/compressed-backend.spec.ts` (mock flag
  `compressLikeVercel`) showed the same JSON error alert before the fix.
- **Fix:** the forwarder asks the backend for `accept-encoding: identity`;
  Next compresses once for the browser. The test passes; Playwright 99 of
  99, lint and typecheck clean.
- **Still broken after that deploy (second cause):** a 4 KB answer
  (`/api/nope-xxxx…`, a 404 that repeats the path, so no sign-in needed)
  came back as gzip bytes with no `Content-Encoding`, even when the client
  asked for no compression. Asked for `identity`, the backend correctly sent
  plain JSON with `content-length: 4068`; the forwarder copied that length,
  and on Vercel Next then gzipped the body without labelling it. Next
  running locally recomputes the header, so local tests could not show it.
  **Fix attempt:** the forwarder no longer copies `content-length`.
- **Still broken after that deploy (real cause):** the live 4 KB answer
  (cache MISS) was still gzip with no label, and its bytes
  (`1f8b 0800 … 0000 00ff ff`) are a streaming gzip: Next's own
  compression (`compress` is on by default). On Vercel, which compresses
  again at its edge, the label was lost. **Fix:** `compress: false` in
  `frontend/next.config.ts` (Vercel and Caddy compress once, labelled), and
  the forwarder unpacks any answer that still arrives compressed. New test
  "the /api forwarder sends plain JSON" failed before (`content-encoding`
  "gzip") and passes after; Playwright 100 of 100.

### I-056 · After deleting a page, `next build` failed on an old `.next/types`
- **Seen:** 30 Dec 2026, removing Video Q&A (D-049). `npx tsc --noEmit` and
  the Playwright build (`next build`) stopped with "Failed to type check":
  `.next/types/validator.ts: Cannot find module '../../app/video-qa/layout.js'`.
- **Cause:** `frontend/tsconfig.json` includes `.next/types/**/*.ts`. That
  folder was left by a build on 28 Dec (builds now go to `.next-e2e` or
  `.next/dev`), so it still listed the deleted page. Any build reads it.
- **Fix:** deleted `frontend/.next/types` only (generated; the running dev
  server uses `.next/dev`). Typecheck clean, Playwright 93 of 93.

### I-057 · Phones and tablets: long text ran out of its box, grids split into odd parts
- **Seen:** 30 Dec 2026, by the owner on a phone: the resume file name ran
  out of its space, and pages looked split into separate parts.
- **Reproduced:** new `e2e/mobile-layout.spec.ts` loads every screen at 320,
  360, 390, 768, 1024 and 1280 px, light and dark, with long file names,
  titles, company names and emails, and lists every element that sticks
  out of its parent or the screen, and every fixed grid that leaves one item
  alone on its last row. Before the fix it found:
  - Resume, while uploading: "Reading <file name>…" was 779 px wide in a
    254 px box (`.upload-message` is a flex row and the name had no break
    point).
  - Profile: a long email pushed the delete-account field out of its card.
  - Job list at 320 px: Refresh ran off the screen beside the title.
  - Phone tab bar: still 6 columns for 5 pages (since D-049), 56 px empty.
  - Applications at tablet widths: counters in rows of 5 and 1.
  - Profile: Experience and Where you can work in rows of 2 and 1.
  - Job page under 1100 px: side cards in rows of 2 and 1, with a hole.
  - Sidebar when signed in: "Dark mode" broke over two lines.
- **Cause:** boxes holding user text could not shrink below the longest word
  (no `overflow-wrap: anywhere`, grid and flex children with
  `min-width: auto`), and `auto-fit`/`auto-fill` grids for a fixed number of
  items.
- **Fix:** one section in `app/design-system.css` ("Small screens and long
  text"): wrapping for notices, hints, file names and emails, `min-width: 0`
  for cards and fields; counters 6 or 3 columns; choice groups by container
  width (3 options: 1 or 3 columns, others 1 or 2); job page side cards one
  column under 1100 px; tab bar one column per page; on phones the title
  and Refresh stacked and the toolbar in rows; theme button on its own row
  in the signed-in sidebar; page labels in capitals (Profile's said
  "Account", Resume's said "PROFILE", now "FOR MATCHING"). Landing
  screenshots made again.
- **Proof:** the spec failed before (list above, real output) and passes
  after, 12 of 12; Playwright 105 of 105, lint and typecheck clean.

### I-058 · Applications card overflowed just above the sidebar breakpoint
- **Seen:** 30 Dec 2026, when asked "is it fully responsive?": the I-057
  check covered only 6 widths, so the same spec was run at 17 more widths
  (340 to 2560 px) and 4 phone-landscape sizes (568x320 to 932x430).
- **Reproduced:** failed at 901 px and 932x430 only, light and dark:
  "/applications: content wider than box (219 > 206): div.app-main", with
  the title, company and badges outside their parent.
- **Cause:** above 900 px the sidebar shows and the Applications card goes
  back to 3 columns (title, 170 px, 170 px), chosen by the window width. At
  901-940 px the room left gives the title column 206 px, narrower than the
  "Follow-up overdue · date" badge (219 px, `nowrap`).
- **Fix:** the card layout follows the list's own width (container query on
  `.app-list`: 2 columns under 720 px, 1 under 440 px), `.app-main` gets
  `min-width: 0`, and a badge in a row may wrap instead of overflowing.
- **Proof:** all 60 runs at the 30 extra sizes pass; 901x800 and 932x430 are
  now in `mobile-layout.spec.ts` (16 runs). Playwright 109, lint and
  typecheck clean.
