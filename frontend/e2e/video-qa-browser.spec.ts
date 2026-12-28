import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { MOCK, mockRequests, mockState, watchErrors } from './helpers';

// Serverless (Vercel, D-044): the browser takes the frames, so the recording
// never leaves the computer; only small JPEG frames go, one per request.
// two-screens.webm: 4 s, red for 2 s, then blue (made with the project's ffmpeg).
const video = { name: 'two-screens.webm', mimeType: 'video/webm', buffer: readFileSync(resolve('e2e', 'fixtures', 'two-screens.webm')) };

test.describe('Video Q&A read in the browser', () => {
  test('takes one frame per screen, sends frames one at a time, then shows the answers', async ({ page, request }) => {
    await mockState(request, { runMode: 'serverless' });
    const errors = watchErrors(page);
    await page.goto('/video-qa');
    await page.getByLabel('Screen recording').setInputFiles(video);

    const results = page.getByRole('region', { name: 'Questions and answers' });
    await expect(results.getByRole('heading', { name: 'Which colour is the screen?' })).toBeVisible({ timeout: 30_000 });
    await expect(results.getByRole('listitem', { name: 'blue (AI answer)' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Done.' })).toBeVisible();

    // Two screens, two frames: red at 0 s and blue at 2 s, each a JPEG well under Vercel's 4.5 MB.
    const state = await (await request.get(`${MOCK}/__mock/state`)).json() as { framesSeen: Array<{ seconds: number; jpeg: boolean; bodyBytes: number }> };
    expect(state.framesSeen.map((frame) => frame.seconds)).toEqual([0, 2]);
    expect(state.framesSeen.every((frame) => frame.jpeg && frame.bodyBytes < 4_500_000)).toBe(true);
    // The recording itself was never uploaded.
    const calls = await mockRequests(request);
    expect(calls.some((call) => call.method === 'POST' && call.path === '/video-qa')).toBe(false);
    expect(calls.filter((call) => call.method === 'POST' && call.path.startsWith('/video-qa/')).map((call) => call.path.replace(/vqa-\d+/, 'ID'))).toEqual([
      '/video-qa/browser', '/video-qa/ID/frame', '/video-qa/ID/frame', '/video-qa/ID/frames-done', '/video-qa/ID/answer-step',
    ]);
    errors.assertNone();
  });

  test('a file this browser cannot play gets a clear message, and nothing is sent', async ({ page, request }) => {
    await mockState(request, { runMode: 'serverless' });
    await page.goto('/video-qa');
    await page.getByLabel('Screen recording').setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video at all') });
    await expect(page.getByRole('status').filter({ hasText: 'This browser cannot play this recording. Try an MP4 (H.264) or WebM file.' })).toBeVisible({ timeout: 15_000 });
    expect((await mockRequests(request)).some((call) => call.method === 'POST' && call.path.startsWith('/video-qa'))).toBe(false);
  });
});
