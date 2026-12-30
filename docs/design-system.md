# ApplyMate design system

How every ApplyMate screen should look and behave, and why. Follow it for any
new screen or change. The dashboard (Discover and Matches) is the reference
design. Every other screen uses the same frame, tokens and components.

- Code: `frontend/app/design-system.css` (tokens and components),
  `frontend/app/components/app-shell.tsx` (sidebar and theme),
  `frontend/app/components/page-header.tsx`, `frontend/app/components/dropzone.tsx`.
- Test: `frontend/e2e/design.spec.ts` checks the rules below on every screen.
- Decision record: D-019 in [decisions.md](decisions.md).

## 1. Principles

These come from the research in section 11.

1. **One frame for every screen.** Every screen uses the same sidebar, theme,
   header, cards and buttons. Users should never have to relearn the app
   between pages (NN/g heuristic 4, "Consistency and standards").
2. **The most important thing first.** Each screen has one main job: read the
   job, edit the resume, track applications, add a job, read the answers. Put
   that job in the wide column, and put actions and help in the narrow side
   column. On phones, the side column moves to the top when it holds the first
   action, such as an upload.
3. **Say what happened, where it happened.** Every action shows its result
   right next to the control that started it, in plain words, with a colour
   *and* a word. A message off screen looks like "nothing happened" (see issue
   I-014).
4. **Accessible by default.** Meet WCAG 2.2 AA:
   - text contrast at least 4.5:1
   - borders of controls at least 3:1
   - targets at least 24 px (we use 44 px)
   - a visible focus ring
   - every input has a label
5. **Honest labels.** AI output is always marked as AI ("AI answer · check
   it", "AI match"). Trust is never a percentage (CLAUDE.md, Label rules).

## 2. Layout

| Part | Rule |
| --- | --- |
| Frame | `AppShell`: 220 px sidebar and a content column up to 1180 px wide, 34/42 px padding |
| Sidebar | Sticky, full height. At 900 px or less, icons only. At 620 px or less, a top bar (logo, theme button) and a **fixed bottom tab bar** with all six pages. Nothing scrolls sideways. Never put `backdrop-filter` or `transform` on `.sidebar`: it breaks the fixed bar (I-036) |
| Header | `PageHeader`: eyebrow, Georgia title, a lede of 68 characters or fewer, optional actions on the right |
| Body | `.layout-split`: main column plus a 340 px side column, 16 px gap. One column at 1100 px or less |
| Spacing | 4 px base, 8 px rhythm: `--space-1` to `--space-7` = 4, 8, 12, 16, 24, 32, 48 |
| Reading width | Long text (job descriptions, ledes) at most about 70 characters a line (`max-width: 72ch`) |

**Public pages** (only the landing and sign-in page, `/login`) use
`<AppShell bare barActions={…}>`. That gives a solid sticky top bar (logo,
theme, Log in, Sign up) instead of the sidebar, because nothing else opens
before signing in. Its own classes are in the "Public landing" section of
`design-system.css`:
- `.landing-hero` (title and the sign-in card side by side; one column at
  900 px or less)
- `.feature-grid`, `.step-list`, `.shot-grid`, `.faq`
- `.landing-cta`

At 420 px or less the word mark hides, so the logo, theme, Log in and Sign up
fit on a 390 px phone. The page text renders on the server; only the
sign-in parts are client components (`app/login/sign-in.tsx`).

Screenshots on it come from `scripts/landing-screenshots.spec.ts`
(`npx playwright test -c playwright.screenshots.config.ts`). It uses sample
jobs and companies only, never real data.

**Profile** is not one of the six main pages: it is the person icon in the
sidebar foot, next to the theme and Sign out (`.account-signout`, `.active`
on the Profile page). On phones it is in the top bar. A new account that has
not set up its profile is sent there first (D-041).

Do not build a page outside `AppShell`. The four old pages that did this
(Resume, Applications, Add job, Video Q&A) had no sidebar and no dark mode
(issue I-024).

## 3. Colour tokens

Colours are CSS variables set on `.light-shell` and `.dark-shell`, so a
component written once works in both themes. **Never hard-code a colour in a
component.** Add a token instead.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | #f7f8f3 | #101713 | Page |
| `--surface` | #ffffff | #17201b | Cards, inputs |
| `--surface-sunken` | #f0f3ee | #1d2822 | Drop zone, neutral notice |
| `--text` | #17231f | #edf4ef | Body text |
| `--text-muted` | #5d6b64 (5.2:1) | #a9b7af (8.0:1) | Hints, meta |
| `--border` | #dde4dd | #29352f | Card edges (decorative) |
| `--border-input` | #7f8f86 (3.4:1) | #66766e (3.5:1) | Input and secondary-button edges |
| `--accent` | #2f6753 | #d8ee7c | Links, selected state |
| `--primary-bg` / `--primary-fg` | #17231f / #fff | #d8ee7c / #17231f | Main button |
| `--ok-*`, `--warn-*`, `--bad-*`, `--info-*` | pale background, dark text | dark background, pale text | Notices and badges (all at least 7:1) |
| `--display-accent` | #d65f43 (3.5:1) | #ef8068 | The italic word in the dashboard title only |

Contrast was measured with the WCAG formula (script in section 10). Two
values were changed on 28 Dec 2026 because they failed:
- Muted text: #68766f was 4.46:1.
- Coral title word: #ef8068 was 2.47:1.

## 4. Typography

| Role | Style |
| --- | --- |
| Page title (h1) | Georgia, `clamp(32px, 3.6vw, 46px)`, line-height 1.05. Exactly **one h1** per page |
| Dashboard hero | Georgia, up to 68 px (dashboard only) |
| Card title (h2) | Georgia, 21 px |
| Body | Sans (Geist), 15–16 px, line-height 1.55 |
| Label | 14 px, bold, sentence case ("Follow-up date", not "FOLLOW-UP DATE") |
| Hint, meta | 13 px, `--text-muted` |
| Eyebrow | 11 px, uppercase, letter-spacing .16em, accent colour; one per header |

Text that the user edits (resume text, notes, email body) is **regular
weight**. It was bold before (issue I-025).

## 5. Components

Use these classes. Do not create a new variant unless a screen really needs
one, and add it here when you do.

| Component | Markup | Notes |
| --- | --- | --- |
| Card | `.card` (+ `.card-head`, `.card-title`, `.card-sub`, `.card-foot`) | One topic per card. The footer holds the card's actions |
| Main button | `.btn.btn-primary` | **One per card**: the next step ("Save text", "Extract details") |
| Secondary button | `.btn.btn-secondary` | Other actions ("Copy all", "Read again") |
| Destructive | `.btn.btn-danger` | Red text and a quiet border. Always ask for confirmation |
| Small | add `.btn-sm` (36 px) | Inside lists only |
| Field | `label.field > span.field-label + span.field-hint? + .input` | The label wraps the input, so clicking the label focuses it |
| Select | `select.input` | ApplyMate chevron, 42 px right padding, never the browser default. Hover and focus ring as for every `.input` |
| Drop zone | `<Dropzone label=… />` | Hidden but focusable `<input type=file>`. Drag and drop works. Looks the same in every browser |
| Notice | `p.notice` + `.ok` / `.error` / `.warn` / `.info` | `role="alert"` for errors, `role="status"` for the rest. Hidden when empty |
| Badge | `.badge` + `.ok` / `.warn` / `.bad` / `.info` | Short state words: "Applied", "Done", "Follow-up overdue" |
| Empty state | `.card.empty-state` | Say why it is empty and what to do, with a button if there is an action |
| Stats | `ul.stat-row` | Counts (Applications) |
| Pills (dashboard) | `.source-pill`, `.score-pill`, `.trust` | Existing job labels. Keep them |

Source names are shown with `sourceLabel()` (`app/lib/sources.ts`): "Lever",
not "lever:gohighlevel".

## 5a. Logo and icons

- **Logo:** `<Logo />` (`app/components/logo.tsx`), an "A" peak with a
  check badge. Its colours come from `--logo-bg` and `--logo-fg` (swapped in
  dark mode).
  - Do not redraw it elsewhere. `app/icon.svg` holds the same drawing.
  - PNGs (favicon, Apple, PWA, share images) are made from it. Regenerate
    them when the mark changes.
- **Icons:** `lucide-react` only.
  - Sizes: 19 px in the nav, 22 px in metric tiles, 13–16 px inline with
    text. Stroke 2, or 2.4 for small or active icons.
  - Always `aria-hidden="true"`, next to a visible word.
  - **Never use text symbols** (⌁ ◆ ↗ ↻ …): `design.spec.ts` fails if one
    appears.
- **Navigation icons:**
  - Discover: Compass
  - Matches: Sparkles
  - Applications: Briefcase
  - Add job: SquarePlus
  - Resume: FileText
  - Theme: Moon / Sun

## 6. States

Every screen that loads data shows all four states:

1. **Loading:** a spinner and words ("Loading…", "Finding jobs…"). After 15 s,
   show an error with Retry (D-014).
2. **Empty:** use the empty state (section 5) with the next step.
3. **Error:** a `.notice.error` or `.state-card.error` that names the problem
   and the fix ("Backend is not reachable. Start the backend and try again.").
   Do not use the words "invalid" or "valid" on their own. Do not start with
   "Sorry" or "Please".
4. **Done:** the data, and an `.ok` notice for actions ("Saved.", "Resume
   uploaded and active.").

Long jobs (refresh, scoring) keep the old data visible and show
progress next to it (issue I-016).

## 7. Forms

Based on the GOV.UK Design System guidance:

- Give every field a visible label. Use a hint for format or for what happens
  to the value ("Saved for you to open later. ApplyMate never opens it.").
- Mark optional fields "(optional)" and required ones "(required)" in the
  label.
- Split long tasks into numbered steps on one page, each in its own card:
  "1. Paste the job", then "2. Check the details".
- Show an error next to the step that caused it, and say what went wrong and
  how to fix it.
- Never clear what the user typed when there is an error.
- Pick-one or pick-many choices with a sentence of explanation use choice
  cards: `.choice-set` (a `fieldset` with a `legend` and a hint),
  `.choice-grid`, and `.choice` around a real checkbox or radio
  (`.choice.checked` when on). The whole card is the label, so it is a large
  target. See the Profile page.
- A destructive action sits in its own `.danger-zone` card at the end of the
  page, with the consequence in words and a button that stays disabled until
  the user types the confirmation (Delete my account).

## 8. Dark mode

- The toggle is in the sidebar, and the choice is saved in `localStorage`
  (`applymate-theme`).
- Everything themed must use the tokens. Check every new screen in both
  themes. `design.spec.ts` checks that cards turn dark.
- Pale pills (`.trust`, `.score-pill`) keep dark text in dark mode. They are
  bright chips on a dark page (contrast at least 12:1).
- Native controls (date picker, select) follow the theme through
  `color-scheme: dark` on `.dark-shell .input`.

## 9. Do and don't

| Do | Don't |
| --- | --- |
| Put the page inside `AppShell` and start with `PageHeader` | Make a separate frame with a "← ApplyMate" link |
| Use the tokens | Write `#fff`, `white` or `#17231f` in a component |
| Set `background-color` in theme overrides | Use the `background:` shorthand on a field: it wipes the select arrow (I-035) |
| Use one main button per card | Use two black buttons side by side |
| Show the result next to the control | Show the result at the bottom of a long page |
| Use friendly names ("Lever", "Remote OK") | Show internal ids ("lever:gohighlevel") |
| Use 44 px targets and a visible focus ring | Remove `outline` |
| Mark AI output as AI | Present AI text as fact |
| Use a heading and a lede on every page | Put two h1 elements on one page |
| Let long text wrap (`overflow-wrap: anywhere` on notices, hints, file names) and give grid and flex children `min-width: 0` | Put user text (file names, emails, links) in a box that cannot shrink below the longest word (I-057) |
| Pick column counts that divide the items (6 counters: 6 or 3 columns; 3 choices: 3 or 1) | Use `auto-fit`/`auto-fill` for a fixed set of items: it leaves one card alone on the last row (I-057) |

## 10. Checklist for a new or changed screen

- [ ] Inside `AppShell`, with the right `active` key, and one `PageHeader`
      with one h1
- [ ] Wide column holds the main task; the side column holds actions and help
- [ ] Loading, empty, error and done states (section 6)
- [ ] Light, dark and 390 px phone checked, with screenshots in the report
- [ ] `e2e/mobile-layout.spec.ts` passes: 320, 360, 390, 768, 1024 and
      1280 px, light and dark, with long file names, titles and emails.
      Add the new page to its `SCREENS`. For a visual check run it with
      `MOBILE_SHOTS=<folder>` and look at every screenshot
- [ ] No sideways scroll on a phone; every page reachable from the tab row
- [ ] Contrast checked for any new colour, with:

  ```sh
  node -e 'const L=h=>{const c=h.match(/\w\w/g).map(x=>parseInt(x,16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};const[a,b]=process.argv.slice(1).map(L).sort((x,y)=>y-x);console.log(((a+.05)/(b+.05)).toFixed(2))' 5d6b64 f7f8f3
  ```

- [ ] Add a case to `e2e/design.spec.ts`
- [ ] Existing tests pass unchanged. If a test must change, the decision log
      says why

## 11. Sources

The research behind these rules, from 28 Dec 2026. These are summaries, not
quotes.

- [W3C: What's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/): target size of at least 24×24 px (2.5.8, AA) and focus not hidden (2.4.11). We use 44 px targets.
- [WebAIM: WCAG 2.2 checklist](https://webaim.org/standards/wcag/wcag22): which criteria are AA and which are AAA.
- [Deque: WCAG 2.2 updates](https://dequeuniversity.com/resources/wcag-2.2): an overview of the new criteria.
- [GOV.UK Design System: error message](https://design-system.service.gov.uk/components/error-message): say what went wrong and how to fix it.
- [GOV.UK: validation pattern](https://design-system.service.gov.uk/patterns/validation): show errors next to the field and keep what the user typed.
- [GOV.UK: question pages](https://design-system.service.gov.uk/patterns/question-pages) and [one thing per page](https://designnotes.blog.gov.uk/2015/07/03/one-thing-per-page/): split long forms into clear steps.
- [NN/g: Consistency and standards](https://www.nngroup.com/articles/consistency-and-standards/): internal consistency (the same patterns everywhere in one product) and external consistency (the conventions users know from elsewhere).
- [NN/g: 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/): visibility of system status, recognition over recall, and error recovery.
- [Material Design: spacing methods](https://material.io/design/layout/spacing-methods.html) and [understanding layout](https://m2.material.io/design/layout): the 8 px rhythm with 4 px for small parts. This is older Material 2 guidance, used here only for the spacing scale.
- [Wix Design System: layout guidelines](https://dev.wix.com/docs/wix-design-system/guidelines/guidelines/layout-guidelines): a dashboard grid with a fixed gap between cards.
- [Shopify App Home: details pattern](https://shopify.dev/docs/api/app-home/patterns/details) and [Siteimprove: detail page](https://fancy.siteimprove.com/patterns/detail/): a detail page has a header that names the item, the main content, and actions that are easy to find. Group more than five fields into titled sections.
- [Glide: dashboard screen guidance](https://cdn.jsdelivr.net/npm/@glideapps/glide-ui@2.8.0/dist/cli/skills/dashboard-screen.md): cards are for items, not for whole page sections; keep tables full width.
