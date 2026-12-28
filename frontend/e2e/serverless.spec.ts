import { expect, test } from '@playwright/test';
import { MOCK, mockState, watchErrors } from './helpers';

// On Vercel nothing runs after a response, so the open job list asks for
// refresh and scoring steps one at a time (D-043). The mock answers like a
// backend with RUN_MODE=serverless.
async function mockGet(request: import('@playwright/test').APIRequestContext) {
  return (await request.get(`${MOCK}/__mock/state`)).json() as Promise<Record<string, unknown>>;
}

test.describe('Serverless steps', () => {
  test('Refresh runs one part per request, shows progress, then the totals', async ({ page, request }) => {
    await mockState(request, { runMode: 'serverless', stepDelayMs: 300 });
    const errors = watchErrors(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: /Refreshing all sources \(\d of 4\)/ })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '2 new, 1 updated.' })).toBeVisible({ timeout: 15_000 });
    expect((await mockGet(request)).stepsRun).toBe(4);
    errors.assertNone();
  });

  test('an open job list continues the refresh when one is due, and does nothing when it is not', async ({ page, request }) => {
    await mockState(request, { runMode: 'serverless', passDue: true, stepDelayMs: 200 });
    await page.goto('/');
    await expect(page.getByRole('status').filter({ hasText: '2 new, 1 updated.' })).toBeVisible({ timeout: 15_000 });
    expect((await mockGet(request)).stepsRun).toBe(4);

    await mockState(request, { runMode: 'serverless', passDue: false });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(1000);
    expect((await mockGet(request)).stepsRun ?? 0).toBe(0);
    await expect(page.getByText(/Refreshing all sources/)).toHaveCount(0);
  });

  test('Score top 20 asks for each job in turn and ends idle', async ({ page, request }) => {
    await mockState(request, { runMode: 'serverless' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Score top 20' }).click();
    await expect(page.getByText(/Queued 2 jobs/)).toBeVisible();
    await expect.poll(async () => (await mockGet(request)).scoreSteps, { timeout: 15_000 }).toBe(2);
    await expect(page.getByRole('status').filter({ hasText: 'Ollama is ready.' })).toBeVisible({ timeout: 15_000 });
  });

  test('on a server (the default) Refresh is one request, as before', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: '3 new, 6 updated.' })).toBeVisible();
    expect((await mockGet(request)).stepsRun ?? 0).toBe(0);
  });
});
