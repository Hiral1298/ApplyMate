import { expect, test } from '@playwright/test';
import { leaveAndReturn, mockRequests, mockState, watchErrors } from './helpers';

test.describe('Job list page (/)', () => {
  test('shows jobs with labels, scored and unscored, with no "null% match"', async ({ page, request }) => {
    await mockState(request);
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Senior Node.js Engineer' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Backend Developer (TypeScript)' })).toBeVisible();
    await expect(page.getByText('84% match')).toBeVisible();
    await expect(page.getByText('Not scored')).toBeVisible();
    await expect(page.getByText(/null% match/)).toHaveCount(0);
    await expect(page.getByText('India OK', { exact: true })).toBeVisible();
    await expect(page.getByText('Visa by employer (UAE)', { exact: true })).toBeVisible();
    await expect(page.getByText('25,000–32,000 AED')).toBeVisible();
    await expect(page.locator('.metrics')).toContainText('2Jobs today');
    await expect(page.locator('.metrics')).toContainText('1Strong matches');
    errors.assertNone();
  });

  test('falls back to the last 3 days when nothing was posted today, and says so', async ({ page, request }) => {
    await mockState(request, { todayEmpty: true });
    await page.goto('/');
    await expect(page.getByText('No jobs posted today yet.')).toBeVisible();
    await expect(page.locator('.metrics')).toContainText('Jobs in the last 3 days');
  });

  test('filters go into the URL and the API query', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await page.getByLabel('When').selectOption('7d');
    await expect(page).toHaveURL(/date=7d/);
    await page.getByLabel('Source').selectOption('greenhouse');
    await expect(page).toHaveURL(/source=greenhouse/);
    await page.getByLabel('Show not eligible').check();
    await page.getByLabel('Sort').selectOption('match');
    await expect(page.locator('.metrics')).toContainText('Jobs in the last 7 days');
    await expect.poll(async () => (await mockRequests(request)).some((r) => r.path === '/jobs' && r.query.date === '7d' && r.query.source === 'greenhouse' && r.query.showIneligible === 'true' && r.query.sort === 'match')).toBe(true);
  });

  test('offers every source, including the new feeds and hand-added jobs', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    const values = await page.getByLabel('Source').locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    expect(values).toEqual(expect.arrayContaining(['himalayas', 'arbeitnow', 'remotive', 'remoteok', 'jobicy', 'weworkremotely', 'hackernews', 'manual', 'greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters']));
    await page.getByLabel('Source').selectOption('hackernews');
    await expect(page).toHaveURL(/source=hackernews/);
    await expect.poll(async () => (await mockRequests(request)).some((r) => r.path === '/jobs' && r.query.source === 'hackernews')).toBe(true);
  });

  test('"Applied this week" counts confirmed applications from the tracker, survives reload, and ignores last week', async ({ page, request, context }) => {
    const lastMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    await mockState(request, {
      weekStart: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      applications: [{ id: 'app-old', jobId: 'job-unscored', status: 'applied', appliedAt: lastMonth, followUpDate: null, notes: null }],
    });
    const errors = watchErrors(page);
    await page.goto('/');
    const applied = page.locator('.metrics article').nth(2);
    await expect(applied).toContainText('0Applied this week');
    // Never leave the machine: answer the employer link with a blank page.
    await context.route(/^https:\/\/(example\.com|job-boards\.greenhouse\.io)\//, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>apply</p>' }));
    const popup = page.waitForEvent('popup');
    await page.getByRole('link', { name: 'Apply', exact: true }).first().click();
    await (await popup).close();
    await leaveAndReturn(page);
    const dialog = page.getByRole('dialog', { name: 'Did you apply?' });
    await expect(dialog).toContainText('Senior Node.js Engineer · Acme Remote');
    await dialog.getByRole('button', { name: 'Yes, I applied' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(applied).toContainText('1Applied this week');
    await expect(page.locator('.job-card').first().locator('.app-status-pill')).toHaveText('Applied');
    await page.reload();
    await expect(applied).toContainText('1Applied this week');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await mockRequests(request)).filter((r) => r.method === 'PUT' && r.path === '/applications/job-scored/status')).toHaveLength(1);
    errors.assertNone();
  });

  test('"Did you apply?": "Not yet" saves the job without counting it; "No" saves nothing', async ({ page, request, context }) => {
    await mockState(request);
    await context.route(/^https:\/\/(example\.com|job-boards\.greenhouse\.io)\//, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>apply</p>' }));
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: 'Did you apply?' });
    for (const [index, answer] of [[0, 'Not yet, save it'], [1, 'No']] as const) {
      const popup = page.waitForEvent('popup');
      await page.getByRole('link', { name: 'Apply', exact: true }).nth(index).click();
      await (await popup).close();
      // Not asked before the user has left the tab.
      await expect(dialog).toHaveCount(0);
      await leaveAndReturn(page);
      await dialog.getByRole('button', { name: answer, exact: true }).click();
    }
    await expect(page.locator('.metrics article').nth(2)).toContainText('0Applied this week');
    await expect(page.locator('.job-card').first().locator('.app-status-pill')).toHaveText('Saved');
    const puts = (await mockRequests(request)).filter((r) => r.method === 'PUT');
    expect(puts.map((r) => r.path)).toEqual(['/applications/job-scored/status']);
  });

  test('the old browser-only Apply click counter is no longer counted', async ({ page, request, context }) => {
    await mockState(request);
    await context.addInitScript(() => {
      localStorage.setItem('applymate-applied-this-week', '3');
      localStorage.setItem('applymate-applied-dates', JSON.stringify([new Date().toISOString()]));
    });
    await page.goto('/');
    await expect(page.locator('.metrics article').nth(2)).toContainText('0Applied this week');
  });

  test('Matches opens the job list sorted by match score; Applications opens the tracker', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await page.getByRole('link', { name: 'Matches' }).click();
    await expect(page).toHaveURL(/\?sort=match/);
    await expect(page.getByLabel('Sort')).toHaveValue('match');
    await expect(page.getByRole('link', { name: 'Matches' })).toHaveClass(/active/);
    await expect.poll(async () => (await mockRequests(request)).some((r) => r.path === '/jobs' && r.query.sort === 'match')).toBe(true);
    await page.getByLabel('Sort').selectOption('newest');
    await expect(page).not.toHaveURL(/sort=/);
    await page.getByRole('link', { name: 'Applications' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Applications' })).toBeVisible();
  });

  test('keeps settings saved under the old ApplyWise names', async ({ page, request, context }) => {
    await mockState(request);
    await context.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('applywise-theme', 'dark');
        localStorage.setItem('applywise-applied-this-week', '2');
        sessionStorage.setItem('seeded', '1');
      }
    });
    await page.goto('/');
    await expect(page.locator('main.dark-shell')).toBeVisible();
    // Old keys move to the new names (the click count itself is no longer shown).
    expect(await page.evaluate(() => localStorage.getItem('applymate-applied-this-week'))).toBe('2');
    const leftover = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('applywise-')));
    expect(leftover).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('applymate-theme'))).toBe('dark');
  });

  test('Refresh shows new/updated counts and names failing company boards', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await page.getByRole('button', { name: /Refresh/ }).click();
    await expect(page.getByText('3 new, 6 updated. Problems: greenhouse: Missing Co: HTTP 404')).toBeVisible();
    await expect(page.getByText(/^Updated /)).toBeVisible();
  });

  test('keeps showing jobs on Discover and Matches while a slow refresh runs', async ({ page, request }) => {
    await mockState(request, { refreshDelayMs: 6000 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Senior Node.js Engineer' })).toBeVisible();
    await page.getByRole('button', { name: /Refresh/ }).click();
    await expect(page.getByRole('button', { name: /Refreshing…/ })).toBeDisabled();
    await expect(page.getByText(/Refreshing all sources/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Senior Node.js Engineer' })).toBeVisible();

    await page.getByRole('complementary', { name: 'Primary navigation' }).getByRole('link', { name: /Matches/ }).click();
    await expect(page).toHaveURL(/sort=match/);
    await expect(page.getByRole('heading', { name: 'Senior Node.js Engineer' })).toBeVisible();
    await expect(page.getByText('Finding jobs…')).toHaveCount(0);

    // When the refresh ends, its result shows and the list is loaded again.
    const before = (await mockRequests(request)).filter((r) => r.path === '/jobs').length;
    await expect(page.getByText('3 new, 6 updated. Problems: greenhouse: Missing Co: HTTP 404')).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await mockRequests(request)).filter((r) => r.path === '/jobs').length).toBeGreaterThan(before);
    await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
  });

  test('with a daily AI limit, the AI status shows how many requests are used today', async ({ page, request }) => {
    await mockState(request, { aiCallsToday: 12, aiDailyLimit: 50 });
    await page.goto('/');
    await expect(page.getByRole('status').filter({ hasText: 'Ollama is ready. AI requests today: 12 of 50.' })).toBeVisible();
    // No limit (local use): nothing about it.
    await mockState(request, { aiCallsToday: 3, aiDailyLimit: 0 });
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'Ollama is ready.' })).toBeVisible();
    await expect(page.getByText(/AI requests today/)).toHaveCount(0);
  });

  test('Score top 20 queues jobs and shows live progress, then reloads scores', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await expect(page.getByRole('status').filter({ hasText: 'Ollama is ready.' })).toBeVisible();
    await page.getByRole('button', { name: 'Score top 20' }).click();
    await expect(page.getByText(/Queued 2 jobs/)).toBeVisible();
    await expect(page.getByText(/Scoring Senior Node.js Engineer · 1 waiting/)).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await mockRequests(request)).filter((r) => r.path === '/jobs').length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  });

  test('shows when Ollama is down', async ({ page, request }) => {
    await mockState(request, { ollama: 'down' });
    await page.goto('/');
    await expect(page.getByText('Ollama is not running at http://127.0.0.1:11434')).toBeVisible();
  });

  test('shows when a model is missing', async ({ page, request }) => {
    await mockState(request, { ollama: 'missing' });
    await page.goto('/');
    await expect(page.getByText('Missing Ollama model(s): qwen3:8b')).toBeVisible();
  });

  test('shows an error when the backend fails', async ({ page, request }) => {
    await mockState(request, { jobsStatus: 500 });
    await page.goto('/');
    await expect(page.locator('.state-card.error')).toHaveText('Backend returned 500');
  });

  test('stops waiting for a backend that does not answer, and Retry loads the jobs', async ({ page, request }) => {
    test.setTimeout(45_000);
    await mockState(request, { jobsDelayMs: 30_000 });
    await page.goto('/');
    await expect(page.getByText('Finding jobs…')).toBeVisible();
    await expect(page.locator('.state-card.error')).toHaveText('The backend did not answer within 15 seconds. Check that it is running, then retry.', { timeout: 20_000 });
    await expect(page.getByText('Finding jobs…')).toHaveCount(0);
    await request.post('http://localhost:3105/__mock/state', { data: { jobsDelayMs: 0 } });
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { name: 'Senior Node.js Engineer' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });

  test('dark mode toggles and is remembered without a hydration error', async ({ page, request }) => {
    await mockState(request);
    const errors = watchErrors(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Toggle dark mode' }).click();
    await expect(page.locator('main.dark-shell')).toBeVisible();
    await page.reload();
    await expect(page.locator('main.dark-shell')).toBeVisible();
    errors.assertNone();
  });

  test('navigation links reach the job and resume pages', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await page.getByRole('link', { name: 'Senior Node.js Engineer' }).click();
    await expect(page).toHaveURL(/\/jobs\/job-scored$/);
    await page.goto('/');
    await page.getByRole('link', { name: /Resume/ }).click();
    await expect(page).toHaveURL(/\/resume$/);
  });
  test('keeps the sidebar in place while the page scrolls', async ({ page, request }) => {
    await mockState(request);
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Senior Node.js Engineer' })).toBeVisible();
    const scrollable = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(scrollable).toBeGreaterThan(200);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    const sidebar = await page.getByRole('complementary', { name: 'Primary navigation' }).boundingBox();
    expect(sidebar?.y).toBe(0);
    await expect(page.getByRole('button', { name: 'Toggle dark mode' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });

  test('has ApplyMate tab icons and share tags', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await expect(page).toHaveTitle('ApplyMate — Jobs for India and worldwide');
    await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', /^\/icon\.svg/);
    await expect(page.locator('link[rel="icon"][type="image/x-icon"]')).toHaveAttribute('href', /^\/favicon\.ico/);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', /^\/apple-icon\.png/);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'ApplyMate — Jobs for India and worldwide');
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'ApplyMate');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/opengraph-image\.png/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    const image = await request.get(new URL('/opengraph-image.png', page.url()).toString());
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
    await page.goto('/resume');
    await expect(page).toHaveTitle('Resume · ApplyMate');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Resume · ApplyMate');
  });
});

test.describe('Job list without working JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  // A tab whose scripts died (for example after the dev server restarted) shows only the server HTML.
  test('the loading card tells the user to reload after 20 seconds', async ({ page, request }) => {
    test.setTimeout(60_000);
    await mockState(request);
    await page.goto('/?sort=match');
    const hint = page.getByText('Still loading? Reload the page');
    // Dev draws "Finding jobs…" first; the production build draws "Loading ApplyMate…".
    await expect(page.getByText(/Finding jobs…|Loading ApplyMate…/)).toBeVisible();
    await expect(hint).toBeHidden();
    await expect(hint).toBeVisible({ timeout: 30_000 });
  });
});
