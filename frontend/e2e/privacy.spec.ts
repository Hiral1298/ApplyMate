import { expect, test } from '@playwright/test';
import { mockState, watchErrors } from './helpers';

// The public privacy page (Google asks for its link when the app is published).
const signedOut = { auth: { mode: 'google', configured: true, signupMode: 'open', authenticated: false, email: null } };

test.describe('Privacy page', () => {
  test('is linked from the landing page and opens without signing in', async ({ page, request }) => {
    await mockState(request, signedOut);
    const errors = watchErrors(page);
    await page.goto('/login');
    await page.locator('.landing-footer').getByRole('link', { name: 'Privacy' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page).toHaveTitle('Privacy · ApplyMate');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    for (const name of ['What ApplyMate stores', 'What it sends to other services', 'What it does not do', 'Deleting your data']) {
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    }
    // Public page: the top bar, no app sidebar, and no redirect to /login.
    await expect(page.locator('.public-bar:visible')).toHaveCount(1);
    await expect(page.locator('.sidebar:visible')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to ApplyMate' }).click();
    await expect(page).toHaveURL(/\/login$/);
    errors.assertNone();
  });

  test('the text comes from the server and search engines may index it', async ({ request }) => {
    const html = await (await request.get('/privacy')).text();
    for (const text of ['Delete my account', 'There are no ads, no analytics and no tracking scripts', 'never sees your Google password']) expect(html).toContain(text);
    expect(html).toMatch(/<meta name="robots" content="index, nofollow"/);
    expect(html).toContain('<link rel="canonical" href="http://localhost:3001/privacy"');
  });

  test('on a phone and in dark mode nothing scrolls sideways', async ({ page, request }) => {
    await mockState(request, signedOut);
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('button', { name: 'Toggle dark mode' }).click();
    await expect(page.locator('main.dark-shell')).toBeVisible();
    await expect(page.locator('.privacy-section').first()).toHaveCSS('background-color', 'rgb(23, 32, 27)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    errors.assertNone();
  });
});
