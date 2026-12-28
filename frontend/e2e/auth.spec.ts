import { expect, test } from '@playwright/test';
import { MOCK, mockState, watchErrors } from './helpers';

// Sign-in (decision D-032) and same-origin /api calls (decision D-031).
const signedOut = { auth: { mode: 'google', configured: true, authenticated: false, email: 'owner@example.com' } };

test.describe('Sign-in', () => {
  test('a signed-out visitor is sent to /login, signs in with Google and comes back', async ({ page, request }) => {
    await mockState(request, signedOut);
    const errors = watchErrors(page);
    await page.goto('/applications');
    await expect(page).toHaveURL(/\/login\?next=%2Fapplications$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Sign in' })).toBeVisible();
    await expect(page).toHaveTitle('Log in or sign up · ApplyMate');
    await page.getByRole('link', { name: 'Sign in with Google' }).click();
    await expect(page).toHaveURL(/\/applications$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Applications' })).toBeVisible();
    const sidebar = page.getByRole('complementary', { name: 'Primary navigation' }).filter({ visible: true });
    await expect(sidebar.getByText('owner@example.com')).toBeVisible();
    errors.assertNone();
  });

  test('a job page rendered on the server also asks for sign-in', async ({ page, request }) => {
    await mockState(request, signedOut);
    await page.goto('/jobs/job-scored');
    await expect(page).toHaveURL(/\/login\?next=%2Fjobs%2Fjob-scored$/);
    await page.getByRole('link', { name: 'Sign in with Google' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Senior Node.js Engineer' })).toBeVisible();
  });

  test('Sign out ends the session and the API is closed again', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    await expect(page.getByRole('heading', { level: 1, name: 'Your resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/login\?signedOut=1$/);
    await expect(page.getByRole('status').filter({ hasText: 'You are signed out.' })).toBeVisible();
    const me = await (await request.get(`${MOCK}/auth/me`)).json() as { authenticated: boolean };
    expect(me.authenticated).toBe(false);
    await page.goto('/resume');
    await expect(page).toHaveURL(/\/login\?next=%2Fresume$/);
  });

  test('shows a clear reason when sign-in is refused or not set up', async ({ page, request }) => {
    await mockState(request, signedOut);
    await page.goto('/login?error=not_allowed');
    await expect(page.locator('.notice.error')).toHaveText(/not allowed to use ApplyMate/);
    await page.goto('/login?error=too_many');
    await expect(page.locator('.notice.error')).toHaveText(/Too many sign-in attempts/);
    await mockState(request, { auth: { mode: 'google', configured: false, authenticated: false, email: null } });
    await page.goto('/login');
    await expect(page.getByRole('status').filter({ hasText: 'not set up on this server yet' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeDisabled();
    // A stale link still lands on the same clear message.
    await page.goto('/api/auth/google');
    await expect(page).toHaveURL(/\/login\?error=not_configured$/);
    await expect(page.locator('.notice.error')).toHaveText(/not set up on this server yet/);
  });

  test('with AUTH_MODE=off there is no Sign out button and /login says sign-in is off', async ({ page, request }) => {
    await mockState(request, { auth: { mode: 'off', configured: false, authenticated: true, email: null } });
    await page.goto('/resume');
    await expect(page.getByRole('heading', { level: 1, name: 'Your resume' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
    await page.goto('/login');
    await expect(page.getByRole('status').filter({ hasText: 'Sign-in is off on this computer' })).toBeVisible();
    await expect(page.locator('.public-bar').getByRole('link', { name: 'Open ApplyMate' })).toHaveAttribute('href', '/');
    await page.locator('.login-card').getByRole('link', { name: 'Open ApplyMate' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('the sign-in page follows the design system in light, dark and at 390 px', async ({ page, request }) => {
    await mockState(request, signedOut);
    const errors = watchErrors(page);
    await page.goto('/login');
    await expect(page.locator('h1')).toHaveCount(1);
    // A public top bar with the logo instead of the app's sidebar and page links.
    await expect(page.locator('.public-bar .brand svg.brand-logo')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Primary navigation' })).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await page.getByRole('button', { name: 'Toggle dark mode' }).click();
    await expect(page.locator('main.dark-shell')).toBeVisible();
    await expect(page.locator('.card').first()).toHaveCSS('background-color', 'rgb(23, 32, 27)');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    errors.assertNone();
  });

  test('on a phone, Sign out sits in the top bar next to the theme button', async ({ page, request }) => {
    await mockState(request);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/resume');
    const signOut = page.getByRole('button', { name: 'Sign out' }).filter({ visible: true });
    await expect(signOut).toBeInViewport();
    const box = await signOut.boundingBox();
    expect(box!.y).toBeLessThan(60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
});

test('the browser only calls its own address under /api, never the backend directly', async ({ page, request }) => {
  await mockState(request);
  const calls: string[] = [];
  page.on('request', (req) => calls.push(req.url()));
  for (const path of ['/', '/?sort=match', '/applications', '/resume', '/video-qa', '/jobs/job-scored']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
  }
  await page.waitForLoadState('networkidle');
  expect(calls.filter((url) => url.includes(':3105'))).toEqual([]);
  expect(calls.some((url) => new URL(url).pathname.startsWith('/api/jobs'))).toBe(true);
  expect(calls.some((url) => new URL(url).pathname === '/api/auth/me')).toBe(true);
});
