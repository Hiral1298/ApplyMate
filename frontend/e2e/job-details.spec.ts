import { expect, test } from '@playwright/test';
import { mockState, watchErrors } from './helpers';

test.describe('Job details page (/jobs/[id])', () => {
  test('shows the job, labels, links and a sanitized description', async ({ page, request }) => {
    await mockState(request);
    const errors = watchErrors(page);
    await page.goto('/jobs/job-scored');
    await expect(page.getByRole('heading', { level: 1, name: 'Senior Node.js Engineer' })).toBeVisible();
    await expect(page.getByText('Acme Remote · Remote')).toBeVisible();
    await expect(page.getByText('India OK', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Apply', exact: true })).toHaveAttribute('href', 'https://example.com/apply/acme');
    await expect(page.getByRole('link', { name: 'Apply', exact: true })).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.getByRole('link', { name: 'View on himalayas' })).toHaveAttribute('href', 'https://himalayas.app/jobs/acme');
    await expect(page.locator('.prose strong')).toHaveText('NestJS');
    await expect(page.locator('.prose script')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: boolean }).__xss)).toBeUndefined();
    errors.assertNone();
  });

  test('opens at once and scores in the background instead of waiting for the AI', async ({ page, request }) => {
    await mockState(request, { scoreDelayMs: 4000 });
    const started = Date.now();
    await page.goto('/jobs/job-unscored');
    await expect(page.getByRole('heading', { level: 1, name: 'Backend Developer (TypeScript)' })).toBeVisible();
    expect(Date.now() - started).toBeLessThan(3500);
    const panel = page.getByTestId('match-panel');
    await expect(panel.getByText('Not scored yet')).toBeVisible();
    await expect(panel.getByText(/Scoring with local AI/)).toBeVisible();
    await expect(panel.getByText('77% match')).toBeVisible({ timeout: 10_000 });
    await expect(panel.getByText('Good backend overlap.')).toBeVisible();
    await expect(panel.getByText('Missing: Go')).toBeVisible();
  });

  test('keeps the old score and explains when Ollama is down', async ({ page, request }) => {
    await mockState(request, { scoreMode: 'ollama_down' });
    await page.goto('/jobs/job-scored');
    const panel = page.getByTestId('match-panel');
    await expect(panel.getByText('84% match')).toBeVisible();
    await expect(panel.getByText(/Could not score: Ollama is not running/)).toBeVisible();
  });

  test('unknown job shows a clear message', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/jobs/does-not-exist');
    await expect(page.getByText('Job not found or backend unavailable.')).toBeVisible();
  });
  test('uses the dashboard layout: sidebar, shared dark mode and a way back', async ({ page, request }) => {
    await mockState(request);
    await page.addInitScript(() => localStorage.setItem('applymate-theme', 'dark'));
    const errors = watchErrors(page);
    await page.goto('/jobs/job-unscored');
    const sidebar = page.getByRole('complementary', { name: 'Primary navigation' });
    await expect(sidebar.getByRole('link', { name: /Discover/ })).toHaveAttribute('aria-current', 'page');
    await expect(sidebar.getByRole('link', { name: /Video Q&A/ })).toBeVisible();
    await expect(page.locator('main.dark-shell')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Apply' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trust reasons' })).toContainText('Known source API');
    await expect(page.getByRole('region', { name: 'Email draft' })).toBeVisible();
    await page.getByRole('button', { name: 'Toggle dark mode' }).click();
    await expect(page.locator('main.light-shell')).toBeVisible();
    await page.getByRole('link', { name: 'Back to jobs', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    // Next.js keeps the page just left mounted but hidden, so check the visible one.
    await expect(page.getByRole('heading', { level: 1, name: /Find work worth/ })).toBeVisible();
    await expect(page.locator('main.light-shell').filter({ visible: true })).toHaveCount(1);
    errors.assertNone();
  });
});
