import { expect, test } from '@playwright/test';
import { mockRequests, mockState, watchErrors } from './helpers';

const video = { name: 'assessment.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fake video bytes') };

test.describe('Video Q&A page (/video-qa)', () => {
  test('is in the sidebar', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/');
    await page.getByRole('complementary', { name: 'Primary navigation' }).getByRole('link', { name: /Video Q&A/ }).click();
    await expect(page).toHaveURL(/\/video-qa$/);
    await expect(page.getByRole('heading', { name: 'Video Q&A' })).toBeVisible();
    await expect(page).toHaveTitle('Video Q&A · ApplyMate');
  });

  test('uploads a recording, shows progress, then every question with its AI answer', async ({ page, request, context }) => {
    await mockState(request);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = watchErrors(page);
    await page.goto('/video-qa');
    await page.getByLabel('Screen recording').setInputFiles(video);

    // Progress while the backend reads the recording.
    await expect(page.getByText(/Reading questions on screen: frame 1 of 3|Answering: question 1 of 2/)).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Progress for assessment.mp4' })).toBeVisible();

    const results = page.getByRole('region', { name: 'Questions and answers' });
    await expect(page.getByText('2 questions from 3 frames')).toBeVisible({ timeout: 15_000 });
    await expect(results.getByRole('heading', { name: 'Which Node.js module is used to create an HTTP server?' })).toBeVisible();
    await expect(results.getByRole('listitem', { name: 'http (AI answer)' })).toBeVisible();
    await expect(results.getByText('The built-in http module provides createServer().')).toBeVisible();
    await expect(results.getByText('It removes duplicate rows from the result.')).toBeVisible();
    await expect(results.getByText('AI answer · check it')).toHaveCount(2);
    await expect(results.getByText('At 0:07')).toBeVisible();
    await expect(results.getByText('Local AI took longer than 120 s and was stopped.')).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);

    await results.getByRole('button', { name: 'Copy all' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Questions and answers copied.' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('1. Which Node.js module is used to create an HTTP server?\n   A. fs\n   B. http');
    expect(copied).toContain('Answer (AI, check it): http');

    const upload = (await mockRequests(request)).find((call) => call.method === 'POST' && call.path === '/video-qa');
    expect(upload?.contentType).toMatch(/^multipart\/form-data/);
    errors.assertNone();
  });

  test('shows the reason when the file is not a video', async ({ page, request }) => {
    await mockState(request, { videoQaMode: 'reject' });
    await page.goto('/video-qa');
    await page.getByLabel('Screen recording').setInputFiles({ ...video, name: 'notes.mp4' });
    await expect(page.getByText('This file is not a video ApplyMate can read. Use an MP4, MOV, WebM or MKV screen recording.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Recordings' })).toHaveCount(0);
  });

  test('shows a failure with its reason, reads it again, and deletes it after confirming', async ({ page, request }) => {
    await mockState(request, { videoQaMode: 'fail' });
    await page.goto('/video-qa');
    await page.getByLabel('Screen recording').setInputFiles(video);
    await expect(page.getByText('Failed')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Run "ollama pull qwen2.5vl:7b".', { exact: false })).toBeVisible();

    await page.getByRole('button', { name: 'Read again' }).click();
    await expect(page.getByText('2 questions from 3 frames')).toBeVisible({ timeout: 15_000 });

    page.once('dialog', (dialog) => void dialog.dismiss());
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('list', { name: 'Recordings' })).toBeVisible();

    page.once('dialog', (dialog) => { expect(dialog.message()).toContain('The video file is deleted too.'); void dialog.accept(); });
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Deleted assessment.mp4.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Recordings' })).toHaveCount(0);
    expect((await mockRequests(request)).filter((call) => call.method === 'DELETE')).toHaveLength(1);
  });
});
