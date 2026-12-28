import { expect, test } from '@playwright/test';
import { MOCK, mockRequests, mockState, watchErrors } from './helpers';

// The profile (D-041) and "Delete my account" (D-040).
test.describe('Profile', () => {
  test('shows the saved profile and saves a change', async ({ page, request }) => {
    await mockState(request);
    const errors = watchErrors(page);
    await page.goto('/applications');
    await page.getByRole('complementary', { name: 'Primary navigation' }).getByRole('link', { name: 'Profile' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Backend, Node.js focus/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /Senior/ })).toBeChecked();
    await expect(page.getByText('ApplyMate supports people living in India for now.')).toBeVisible();

    await page.getByRole('checkbox', { name: /Frontend/ }).check();
    await page.getByRole('radio', { name: /Mid-level/ }).check();
    await page.getByRole('checkbox', { name: /UAE, with an employer visa/ }).uncheck();
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved. Your job list and matches now use this profile.' })).toBeVisible();
    const put = (await mockRequests(request)).filter((call) => call.method === 'PUT' && call.path === '/profile');
    expect(put).toHaveLength(1);
    const state = await (await request.post(`${MOCK}/__mock/state`, { data: {} })).json() as { profile: Record<string, unknown> };
    expect(state.profile).toMatchObject({ roles: ['node-backend', 'frontend'], seniority: 'mid', workModes: ['india', 'visa'] });
    errors.assertNone();
  });

  test('says what is wrong when nothing is chosen', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/profile');
    await page.getByRole('checkbox', { name: /Backend, Node.js focus/ }).uncheck();
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.locator('.notice.error')).toHaveText('Choose at least one role.');
  });

  test('a new account sets up its profile first, then goes on to the resume', async ({ page, request }) => {
    await mockState(request, { auth: { mode: 'google', configured: true, signupMode: 'open', authenticated: true, email: 'new@example.com', onboarded: false }, profile: { roles: [], seniority: 'mid', workModes: ['india'], country: 'IN' } });
    await page.goto('/');
    await expect(page).toHaveURL(/\/profile\?welcome=1&next=%2F$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Set up your profile' })).toBeVisible();
    await page.getByRole('checkbox', { name: /Mobile/ }).check();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page).toHaveURL(/\/resume$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your resume' })).toBeVisible();
  });

  test('after setup the person goes back to the page they asked for', async ({ page, request }) => {
    await mockState(request, { auth: { mode: 'google', configured: true, authenticated: true, email: 'new@example.com', onboarded: false } });
    await page.goto('/applications');
    await expect(page).toHaveURL(/\/profile\?welcome=1&next=%2Fapplications$/);
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Applications' })).toBeVisible();
  });

  test('Delete my account needs the typed email, then signs out with a message', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/profile');
    const button = page.getByRole('button', { name: 'Delete my account' });
    await expect(button).toBeDisabled();
    await page.getByLabel('Type your email to confirm').fill('someone@example.com');
    await expect(button).toBeDisabled();
    await page.getByLabel('Type your email to confirm').fill('Owner@Example.com');
    await button.click();
    await expect(page).toHaveURL(/\/login\?deleted=1$/);
    await expect(page.getByRole('status').filter({ hasText: 'Your account and everything in it were deleted.' })).toBeVisible();
    const state = await (await request.post(`${MOCK}/__mock/state`, { data: {} })).json() as { accountDeleted: boolean };
    expect(state.accountDeleted).toBe(true);
  });

  test('with sign-in off there is nothing to delete, and the page says why', async ({ page, request }) => {
    await mockState(request, { auth: { mode: 'off', configured: false, authenticated: true, email: null, onboarded: true } });
    await page.goto('/profile');
    await expect(page.getByText('everything belongs to the built-in local user')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete my account' })).toHaveCount(0);
  });

  test('the owner of this computer (LOCAL_OWNER_EMAIL) is signed in with Sign out, but cannot delete the local data', async ({ page, request }) => {
    await mockState(request, { auth: { mode: 'google', configured: true, authenticated: true, email: 'owner@example.com', onboarded: true, localOwner: true } });
    await page.goto('/profile');
    await expect(page.getByText("Your account owns this computer's data")).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete my account' })).toHaveCount(0);
    await expect(page.locator('.sidebar-foot:visible').getByRole('button', { name: 'Sign out' })).toBeVisible();
  });
});
