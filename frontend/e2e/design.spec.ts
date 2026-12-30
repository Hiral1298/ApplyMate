import { expect, test } from '@playwright/test';
import { mockRequests, mockState, watchErrors } from './helpers';

// Every screen uses the same frame (docs/design-system.md): sidebar, theme, page header.
const SCREENS = [
  { path: '/resume', nav: /Resume/, title: 'Your resume' },
  { path: '/applications', nav: /Applications/, title: 'Applications' },
  { path: '/add-job', nav: /Add job/, title: 'Add a job' },
  { path: '/jobs/job-scored', nav: /Discover/, title: 'Senior Node.js Engineer' },
  // Profile is the person button next to the theme and Sign out (not one of the five pages).
  { path: '/profile', nav: /^Profile$/, title: 'Your profile', inFoot: true },
];

test.describe('Design system: every screen matches the dashboard', () => {
  for (const screen of SCREENS) {
    test(`${screen.path} has the sidebar, one h1 and follows dark mode`, async ({ page, request }) => {
      await mockState(request);
      const errors = watchErrors(page);
      await page.goto(screen.path);
      const sidebar = page.getByRole('complementary', { name: 'Primary navigation' });
      await expect(sidebar.getByRole('link', { name: screen.nav })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { level: 1, name: screen.title })).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('main.light-shell')).toBeVisible();
      await page.getByRole('button', { name: 'Toggle dark mode' }).click();
      await expect(page.locator('main.dark-shell')).toBeVisible();
      // Cards take the dark surface colour, not white.
      const card = page.locator('.card, .detail-card').first();
      await expect(card).toHaveCSS('background-color', 'rgb(23, 32, 27)');
      errors.assertNone();
    });
  }

  test('on a phone every page is reachable and nothing scrolls sideways', async ({ page, request }) => {
    await mockState(request);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const screen of SCREENS) {
      await page.goto(screen.path);
      await expect(page.getByRole('heading', { level: 1, name: screen.title })).toBeVisible();
      const nav = page.getByRole('complementary', { name: 'Primary navigation' }).getByRole('navigation');
      for (const name of ['Discover', 'Matches', 'Applications', 'Add job', 'Resume']) {
        await expect(nav.getByRole('link', { name: new RegExp(name) })).toBeAttached();
        await expect(nav.getByRole('link', { name: new RegExp(name) })).not.toHaveCSS('display', 'none');
      }
      // Video Q&A was removed (D-049): no link to it anywhere.
      await expect(page.getByRole('link', { name: /Video Q&A/ })).toHaveCount(0);
      const current = screen.inFoot ? page.getByRole('complementary', { name: 'Primary navigation' }).getByRole('link', { name: screen.nav }) : nav.getByRole('link', { name: screen.nav });
      await expect(current).toBeInViewport({ ratio: 0.95 });
      // A bottom tab bar: fixed to the bottom edge, no sideways scrolling, SVG icons (not text symbols).
      const bar = await nav.boundingBox();
      expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(844);
      expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      await expect(nav.locator('a svg')).toHaveCount(5); // five pages since Video Q&A was removed (D-049)
      await expect(page.getByRole('button', { name: 'Toggle dark mode' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }
  });

  test('every screen uses the ApplyMate logo and SVG icons, never text symbols', async ({ page, request }) => {
    await mockState(request);
    for (const screen of SCREENS) {
      await page.goto(screen.path);
      const sidebar = page.getByRole('complementary', { name: 'Primary navigation' }).filter({ visible: true });
      await expect(sidebar.locator('.brand svg.brand-logo')).toBeVisible();
      await expect(sidebar.locator('nav a svg')).toHaveCount(5);
      const text = await page.locator('main').filter({ visible: true }).innerText();
      expect(text).not.toMatch(/[⌁♢⌑▤◎◆↗↻☾⇪]/);
    }
  });

  test('file pickers look the same in every browser but stay keyboard reachable', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    const input = page.getByLabel('Resume file');
    await input.focus();
    await expect(input).toBeFocused();
    await expect(page.locator('.dropzone')).toHaveCSS('outline-style', 'solid');
  });

  test('a resume dropped onto the box uploads like a picked file', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    const dataTransfer = await page.evaluateHandle(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['%PDF-1.4 test'], 'dropped.pdf', { type: 'application/pdf' }));
      return transfer;
    });
    await page.dispatchEvent('.dropzone', 'drop', { dataTransfer });
    await expect(page.getByTestId('upload-message')).toHaveText('Resume uploaded and active.');
    // The mock answers every upload with new-resume.pdf; the request proves the dropped file was sent.
    await expect(page.getByText('Active: new-resume.pdf')).toBeVisible();
    const upload = (await mockRequests(request)).find((r) => r.method === 'POST' && r.path === '/resume');
    expect(upload?.contentType).toMatch(/^multipart\/form-data/);
    expect(upload?.size).toBeGreaterThan(0);
  });

  test('selects use the ApplyMate arrow, not the browser default, in both themes', async ({ page, request }) => {
    await mockState(request);
    await request.post('http://localhost:3105/__mock/state', { data: { applications: [{ id: 'a1', jobId: 'job-scored', status: 'applied', appliedAt: new Date().toISOString(), followUpDate: null, notes: null }] } });
    await page.goto('/applications');
    const select = page.getByRole('combobox', { name: 'Status' });
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await page.getByRole('button', { name: 'Toggle dark mode' }).click();
      await expect(select).toHaveCSS('appearance', 'none');
      await expect(select).toHaveCSS('background-repeat', 'no-repeat');
      await expect(select).toHaveCSS('padding-right', '42px');
    }
  });
});
