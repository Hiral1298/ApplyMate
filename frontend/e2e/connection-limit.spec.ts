import { expect, test } from '@playwright/test';
import { mockRequests, mockState } from './helpers';

// Chrome allows 6 open connections per server. Each job page asks the local
// AI for a score, and that request stays open until the score is ready
// (often a minute). Leaving the page must cancel it, or a few job visits
// block every later request, and the job list never loads.
test('the job list still loads after visiting several jobs while scoring is slow', async ({ page, request }) => {
  test.setTimeout(60_000);
  await mockState(request, { scoreDelayMs: 120_000 });
  await page.goto('/');
  for (let visit = 0; visit < 7; visit += 1) {
    await page.getByRole('link', { name: 'Senior Node.js Engineer' }).filter({ visible: true }).click();
    await expect(page.getByTestId('match-panel').filter({ visible: true }).getByText(/Scoring with local AI/)).toBeVisible();
    await page.getByRole('link', { name: 'Back to jobs', exact: true }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/$/);
  }
  const scoring = (await mockRequests(request)).filter((r) => r.method === 'POST' && /\/score$/.test(r.path)).length;
  console.log(`score requests sent: ${scoring}`);
  expect(scoring).toBeGreaterThanOrEqual(6);
  await page.getByRole('complementary', { name: 'Primary navigation' }).filter({ visible: true }).getByRole('link', { name: /Matches/ }).click();
  await expect(page.getByRole('heading', { name: 'Backend Developer (TypeScript)' }).filter({ visible: true })).toBeVisible({ timeout: 5_000 });
});
