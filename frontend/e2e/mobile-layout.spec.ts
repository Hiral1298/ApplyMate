import { expect, test, type Page } from '@playwright/test';
import { MOCK, mockState } from './helpers';

// Phones: nothing may spill out of its box or off the screen, with long real-world
// text (long resume file names, job titles, company names, emails, notes).
// Set MOBILE_SHOTS=<folder> to also save full-page screenshots for a visual check.
const SHOTS = process.env.MOBILE_SHOTS;
const LONG_FILE = 'Hiral_Patel_Senior_Backend_Engineer_NodeJS_NestJS_TypeScript_Resume_December_2026_final_v3.pdf';
const LONG_TITLE = 'Senior Backend Engineer (Node.js, TypeScript, NestJS) – Payments Platform, Remote India / UAE';
const LONG_COMPANY = 'Northwind Financial Technologies International Private Limited';
const LONG_EMAIL = 'firstname.middlename.lastname.recruiting@northwind-financial-technologies.example.com';

async function longData(request: Parameters<typeof mockState>[0]) {
  await mockState(request);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  await request.post(`${MOCK}/__mock/state`, {
    data: {
      resume: { id: 'r1', fileName: LONG_FILE, text: 'Node.js NestJS PostgreSQL TypeScript '.repeat(40), updatedAt: new Date().toISOString() },
      auth: { mode: 'google', configured: true, authenticated: true, email: LONG_EMAIL, onboarded: true },
      applications: [
        { id: 'a1', jobId: 'job-scored', status: 'applied', appliedAt: new Date().toISOString(), followUpDate: day(-2), notes: 'Spoke to the recruiter; next round is a system design interview with the platform team lead. https://example.com/a/very/long/link/that/should/wrap/somewhere/in/the/notes' },
        { id: 'a2', jobId: 'job-unscored', status: 'interview', appliedAt: new Date().toISOString(), followUpDate: day(3), notes: null },
      ],
    },
  });
  // Long titles and company names on the shared jobs.
  await request.post(`${MOCK}/__mock/long-jobs`, { data: { title: LONG_TITLE, company: LONG_COMPANY } });
}

/** Elements that stick out of their parent's box or off the screen, ignoring scrolling containers. */
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const clips = (el: Element) => ['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(el).overflowX);
    const name = (el: Element) => {
      const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `${el.tagName.toLowerCase()}${cls} "${text}"`;
    };
    const found = new Set<string>();
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') continue;
      if (el.closest('[aria-hidden="true"], nextjs-portal, script, style, svg *')) continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      let inScroller = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (clips(p)) { inScroller = true; break; }
      if (!inScroller && (box.right > width + 1 || box.left < -1)) found.add(`off screen (${Math.round(box.left)}..${Math.round(box.right)} of ${width}): ${name(el)}`);
      // Text wider than its own box (a long word or file name that does not wrap).
      if (style.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !['inline'].includes(style.display)) {
        found.add(`content wider than box (${el.scrollWidth} > ${el.clientWidth}): ${name(el)}`);
      }
      const parent = el.parentElement;
      if (parent && parent !== document.body && !clips(parent) && style.position !== 'absolute') {
        const outer = parent.getBoundingClientRect();
        if (box.right > outer.right + 1 || box.left < outer.left - 1) found.add(`outside parent: ${name(el)} in ${name(parent)}`);
      }
    }
    return [...found];
  });
}

/** Grids with a fixed set of items must not leave one item alone on the last row. */
async function loneLastItems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const grid of Array.from(document.querySelectorAll('.stat-row, .metrics, .choice-grid, .detail-side, .feature-grid, .sidebar nav'))) {
      const items = Array.from(grid.children).filter((el) => el.getBoundingClientRect().height > 0);
      if (items.length < 3) continue;
      const rows = new Map<number, number>();
      for (const item of items) { const top = Math.round(item.getBoundingClientRect().top); rows.set(top, (rows.get(top) ?? 0) + 1); }
      const counts = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, count]) => count);
      if (counts.length > 1 && counts[counts.length - 1] === 1 && counts[0] > 1) found.push(`${grid.className || grid.tagName}: rows of ${counts.join(', ')}`);
    }
    // The phone tab bar: its tabs fill the bar (no empty slot at the end).
    const nav = document.querySelector('.sidebar nav');
    if (nav && getComputedStyle(nav).position === 'fixed') {
      const last = nav.lastElementChild?.getBoundingClientRect();
      const bar = nav.getBoundingClientRect();
      if (last && bar.right - last.right > 12) found.push(`tab bar: ${Math.round(bar.right - last.right)} px empty after the last tab`);
    }
    return found;
  });
}

const SCREENS = [
  { path: '/', h1: /Find work/ },
  { path: '/?sort=match', h1: /Find work/ },
  { path: '/applications', h1: 'Applications' },
  { path: '/add-job', h1: 'Add a job' },
  { path: '/resume', h1: 'Your resume' },
  { path: '/profile', h1: 'Your profile' },
  { path: '/jobs/job-scored', h1: null },
  { path: '/jobs/job-unscored', h1: null },
  { path: '/privacy', h1: null },
];

// Widths: phones, tablet, just above the sidebar breakpoint (901), laptops;
// 932 x 430 is a large phone turned sideways (I-058).
const SIZES: Array<[number, number]> = [[320, 800], [360, 800], [390, 800], [768, 800], [901, 800], [932, 430], [1024, 800], [1280, 800]];
for (const [width, height] of SIZES) {
  for (const theme of ['light', 'dark']) {
    test(`at ${width} px (${theme}) nothing spills out of its box`, async ({ page, request }) => {
      await longData(request);
      await page.setViewportSize({ width, height });
      if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('applymate-theme', 'dark'));
      const problems: string[] = [];
      const visit = async (path: string, label: string) => {
        await page.goto(path);
        await expect(page.locator('h1').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-${theme}-${label}.png`, fullPage: true });
        for (const problem of [...await overflowing(page), ...await loneLastItems(page)]) problems.push(`${path}: ${problem}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} scrolls sideways`).toBe(0);
      };
      for (const screen of SCREENS) await visit(screen.path, screen.path.replace(/[^a-z0-9]+/gi, '_') || 'home');
      // While a resume with a long file name uploads, its name is in the message.
      await request.post(`${MOCK}/__mock/state`, { data: { uploadDelayMs: 1500 } });
      await page.goto('/resume');
      await page.locator('input[type=file]').setInputFiles({ name: LONG_FILE, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
      await expect(page.getByTestId('upload-message')).toContainText(LONG_FILE);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-${theme}-resume-uploading.png`, fullPage: true });
      for (const problem of await overflowing(page)) problems.push(`/resume while uploading: ${problem}`);
      await expect(page.getByText('Resume uploaded and active.')).toBeVisible();
      // The public landing page, signed out.
      await request.post(`${MOCK}/__mock/state`, { data: { auth: { mode: 'google', configured: true, authenticated: false } } });
      await visit('/login', 'login');
      expect(problems).toEqual([]);
    });
  }
}
