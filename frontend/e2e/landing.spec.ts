import { expect, test } from '@playwright/test';
import { mockState, watchErrors } from './helpers';

// The public landing and sign-in page (decision D-039).
const open = { auth: { mode: 'google', configured: true, signupMode: 'open', authenticated: false, email: 'new@example.com' } };
const invite = { auth: { mode: 'google', configured: true, signupMode: 'allowlist', authenticated: false, email: 'owner@example.com' } };
const TITLE = 'Jobs you can actually get, matched to your resume.';

test.describe('Landing page', () => {
  test('open sign-up: Log in and Sign up at the top both start Google sign-in, which creates the account', async ({ page, request }) => {
    await mockState(request, open);
    const errors = watchErrors(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    const bar = page.locator('.public-bar');
    await expect(bar.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/api/auth/google?next=%2F');
    await expect(bar.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/api/auth/google?next=%2F');
    await expect(page.getByRole('heading', { level: 2, name: 'Sign in or create your account' })).toBeVisible();
    await expect(page.getByText('Your first sign-in creates your ApplyMate account.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign up with Google' })).toBeVisible();
    await bar.getByRole('link', { name: 'Sign up' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('complementary', { name: 'Primary navigation' }).filter({ visible: true }).getByText('new@example.com')).toBeVisible();
    errors.assertNone();
  });

  test('invite-only: no Sign up button, and the page says so', async ({ page, request }) => {
    await mockState(request, invite);
    await page.goto('/login?next=%2Fresume');
    const bar = page.locator('.public-bar');
    await expect(bar.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/api/auth/google?next=%2Fresume');
    await expect(bar.getByRole('link', { name: 'Sign up' })).toHaveCount(0);
    await expect(page.getByText('This server is invite-only')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in with Google' })).toBeVisible();
    await page.goto('/login?error=not_allowed');
    await expect(page.locator('.notice.error')).toHaveText(/Sign in with the account on the allow-list/);
  });

  test('a refused account in open mode is told to use a verified Google email', async ({ page, request }) => {
    await mockState(request, open);
    await page.goto('/login?error=not_allowed');
    await expect(page.locator('.notice.error')).toHaveText(/Use a Google account with a verified email address/);
  });

  test('the text comes from the server, search engines may index it, and no user data is in it', async ({ request }) => {
    await mockState(request, open);
    const html = await (await request.get('/login')).text();
    for (const text of ['Fresh jobs every day', 'Scam warnings', 'Three steps to your first matches', 'Is ApplyMate free?', 'Where do the jobs come from?']) expect(html).toContain(text);
    expect(html).toMatch(/<meta name="robots" content="index, nofollow"/);
    expect(html).toContain('<link rel="canonical" href="http://localhost:3001/login"');
    expect(html).not.toContain('new@example.com');
    // The private app pages stay out of search engines.
    expect(await (await request.get('/resume')).text()).toMatch(/<meta name="robots" content="noindex, nofollow"/);
  });

  test('screenshots load, and the FAQ opens with the keyboard', async ({ page, request }) => {
    await mockState(request, open);
    await page.goto('/login');
    const shots = page.locator('.shot img');
    await expect(shots).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await shots.nth(i).scrollIntoViewIfNeeded();
      await expect.poll(() => shots.nth(i).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1280);
      await expect(shots.nth(i)).toHaveAttribute('alt', /.{20,}/);
    }
    const question = page.locator('.faq-item').filter({ hasText: 'Who can see my resume' });
    await expect(question.getByText('Only you.')).toBeHidden();
    await question.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(question.getByText('Only you.')).toBeVisible();
  });

  test('on a phone and in dark mode: the top bar fits, nothing scrolls sideways', async ({ page, request }) => {
    await mockState(request, open);
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    const bar = page.locator('.public-bar');
    for (const name of ['Log in', 'Sign up']) await expect(bar.getByRole('link', { name })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Toggle dark mode' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('button', { name: 'Toggle dark mode' }).click();
    await expect(page.locator('main.dark-shell')).toBeVisible();
    await expect(page.locator('.feature-card').first()).toHaveCSS('background-color', 'rgb(23, 32, 27)');
    // The bar stays solid over the page while scrolling.
    await expect(bar).toHaveCSS('background-color', 'rgb(16, 23, 19)');
    await page.mouse.wheel(0, 2000);
    await expect(bar).toBeInViewport({ ratio: 1 });
    errors.assertNone();
  });

  test('a signed-in visitor goes straight on to the page they asked for', async ({ page, request }) => {
    await mockState(request, { auth: { ...open.auth, authenticated: true } });
    await page.goto('/login?next=%2Fapplications');
    await expect(page).toHaveURL(/\/applications$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Applications' })).toBeVisible();
  });
});
