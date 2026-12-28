import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockRequests, mockState, watchErrors } from './helpers';

test.describe('Email draft (job details)', () => {
  test('writes a draft that can be edited, copied and downloaded, and never sends', async ({ page, request, context }) => {
    await mockState(request);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = watchErrors(page);
    await page.goto('/jobs/job-unscored');
    const panel = page.getByRole('region', { name: 'Email draft' });
    await expect(panel).toContainText('talent@careem.example');
    await panel.getByRole('button', { name: 'Write email draft' }).click();

    await expect(panel.getByLabel('Subject')).toHaveValue('Application for Backend Developer (TypeScript) at Careem – Asha Mehta');
    await expect(panel.getByLabel('Body')).toHaveValue(/Notice period: \[notice period\]/);
    await expect(panel.getByTestId('open-blanks')).toHaveText('Still to fill in: [notice period], [expected salary]');
    await expect(panel.getByRole('list', { name: 'Draft warnings' })).toContainText('Led a team of 20');

    // Edit: filling a blank removes it from the "still to fill in" list.
    const body = await panel.getByLabel('Body').inputValue();
    await panel.getByLabel('Body').fill(body.replace('[notice period]', '30 days'));
    await expect(panel.getByTestId('open-blanks')).toHaveText('Still to fill in: [expected salary]');
    await expect(panel.getByTestId('word-count')).toHaveText(/^\d+ words$/);

    await panel.getByRole('button', { name: 'Copy' }).click();
    await expect(panel.getByText('Copied. Paste it into your email app.')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^To: talent@careem\.example\nSubject: Application for Backend Developer/);
    expect(copied).toContain('Notice period: 30 days');

    const downloadEvent = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Download .txt' }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe('email-careem-backend-developer-typescript.txt');
    expect(await readFile(await download.path(), 'utf8')).toContain('Notice period: 30 days');

    const calls = (await mockRequests(request)).filter((r) => r.method === 'POST').map((r) => r.path);
    expect(calls.filter((path) => path !== '/jobs/job-unscored/score')).toEqual(['/jobs/job-unscored/email-draft']);
    errors.assertNone();
  });

  test('warns when the edited body reaches 150 words', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/jobs/job-unscored');
    const panel = page.getByRole('region', { name: 'Email draft' });
    await panel.getByRole('button', { name: 'Write email draft' }).click();
    await panel.getByLabel('Body').fill(Array.from({ length: 151 }, () => 'word').join(' '));
    await expect(panel.getByTestId('word-count')).toHaveText('151 words (keep it under 150)');
  });

  test('no panel for a job without a recruiter email', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/jobs/job-scored');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Email draft' })).toHaveCount(0);
  });
});
