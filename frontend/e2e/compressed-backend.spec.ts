import { expect, test } from '@playwright/test';
import { mockState, watchErrors } from './helpers';

// I-055: on Vercel the backend's answers come compressed when the caller
// accepts it. The /api forwarder passed the browser's Accept-Encoding on, got
// brotli back, and Next compressed it again under one label, so the profile
// page showed "Unexpected non-whitespace character after JSON".
test('pages still read the backend when it compresses its answers', async ({ page, request }) => {
  await mockState(request, { compressLikeVercel: true });
  const errors = watchErrors(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Backend, Node.js focus/ })).toBeChecked();
  await expect(page.getByText(/JSON/)).toHaveCount(0);

  const answer = await page.evaluate(async () => {
    const response = await fetch('/api/auth/me');
    return { status: response.status, body: await response.text() };
  });
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.body)).toMatchObject({ authenticated: true });
  errors.assertNone();
});

// I-055, second part: Next must not compress /api answers itself (on Vercel
// its gzip lost the label), and an answer the backend compressed anyway is
// unpacked, so the browser always gets plain JSON with no stray label.
test('the /api forwarder sends plain JSON, even from a backend that always compresses', async ({ request }) => {
  await mockState(request, { compressAlways: true });
  const response = await request.get('/api/profile', { headers: { 'accept-encoding': 'gzip, deflate, br' } });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-encoding']).toBeUndefined();
  expect(response.headers()['content-length']).toBeUndefined();
  expect(await response.json()).toMatchObject({ roles: ['node-backend'] });
});
