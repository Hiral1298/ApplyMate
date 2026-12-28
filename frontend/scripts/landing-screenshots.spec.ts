import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { MOCK, mockState } from '../e2e/helpers';

// Screenshots for the landing page. Sample companies and jobs only: never
// real user data. Run with playwright.screenshots.config.ts.
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
const date = (offset: number) => day(offset).slice(0, 10);

const description = `
<p>We are looking for a senior backend engineer to build the APIs behind our payments platform.</p>
<h3>What you will do</h3>
<ul><li>Design and run Node.js and NestJS services used by millions of people.</li><li>Model data in PostgreSQL and keep queries fast.</li><li>Work with product and AI teams on new features.</li></ul>
<h3>What we look for</h3>
<ul><li>5+ years of backend experience with TypeScript.</li><li>Experience with message queues such as Kafka.</li><li>This role is fully remote and open to candidates in India.</li></ul>`;

const job = (id: string, fields: Record<string, unknown>) => ({
  id, location: null, locationRestrictions: [], isRemote: true, source: 'himalayas', sourceUrl: 'https://example.com/jobs', applyUrl: 'https://example.com/apply',
  postedAt: day(0), matchScore: null, matchReason: null, matchedSkills: [], missingSkills: [], eligibilityLabel: 'India OK', eligibilityEvidence: 'Open to candidates in India.',
  trustLabel: 'Looks genuine', trustReasons: ['Known source API'], salaryMin: null, salaryMax: null, currency: null, description, ...fields,
});

const JOBS = [
  job('sample-1', { title: 'Senior Backend Engineer (Node.js)', company: 'Northwind Labs', matchScore: 92, matchReason: 'Strong fit: NestJS APIs and PostgreSQL at scale, as in your resume.', matchedSkills: ['Node.js', 'NestJS', 'PostgreSQL', 'TypeScript'], missingSkills: ['Kafka'] }),
  job('sample-2', { title: 'Senior TypeScript Engineer, Platform', company: 'Bluepeak Systems', source: 'lever:bluepeak', matchScore: 88, postedAt: day(-1), matchedSkills: ['TypeScript', 'Node.js'], missingSkills: ['Go'] }),
  job('sample-3', { title: 'AI Backend Engineer', company: 'Fernway AI', source: 'ashby:fernway', location: 'Berlin, Germany', locationRestrictions: ['Germany'], isRemote: false, matchScore: 81, postedAt: day(-1), eligibilityLabel: 'Visa confirmed', trustLabel: 'Looks genuine' }),
  job('sample-4', { title: 'Backend Developer (Node.js)', company: 'Orbital Pay', source: 'greenhouse:orbitalpay', location: 'Dubai, United Arab Emirates', locationRestrictions: ['Dubai, United Arab Emirates'], isRemote: false, matchScore: 76, postedAt: day(-2), eligibilityLabel: 'Visa by employer (UAE)', salaryMin: 25000, salaryMax: 32000, currency: 'AED' }),
  job('sample-5', { title: 'Staff Engineer, APIs', company: 'Kite Logistics', source: 'remotive', matchScore: 70, postedAt: day(-3), trustLabel: 'Check carefully', trustReasons: ['Company/domain relationship could not be confirmed'] }),
  job('sample-6', { title: 'Node.js Developer', company: 'Lumen Health', source: 'remoteok', matchScore: 58, postedAt: day(-4), eligibilityLabel: 'Unclear', trustLabel: 'Check carefully' }),
];

const APPLICATIONS = [
  { id: 'app-1', jobId: 'sample-1', status: 'applied', appliedAt: day(-3), followUpDate: date(4), notes: 'Referred by a former colleague.' },
  { id: 'app-2', jobId: 'sample-2', status: 'saved', appliedAt: null, followUpDate: date(-1), notes: null },
  { id: 'app-3', jobId: 'sample-4', status: 'interview', appliedAt: day(-6), followUpDate: date(2), notes: 'Technical round on Friday.' },
];

async function shoot(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).webp({ quality: 82 }).toFile(`public/landing/${name}.webp`);
}

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

test('landing page screenshots', async ({ page, request }) => {
  const first = JOBS[0];
  const scoreResults = { [first.id]: { score: first.matchScore, reason: first.matchReason, matchedSkills: first.matchedSkills, missingSkills: first.missingSkills } };
  await mockState(request, { jobs: JOBS, applications: APPLICATIONS, scoreResults, weekStart: day(-7), auth: { mode: 'google', configured: true, authenticated: true, email: 'you@example.com' } });
  expect((await (await request.get(`${MOCK}/auth/me`)).json()).email).toBe('you@example.com');

  await page.goto('/?sort=match');
  await expect(page.getByText('Northwind Labs').first()).toBeVisible();
  await shoot(page, 'matches');

  await page.goto('/jobs/sample-1');
  await expect(page.getByRole('heading', { level: 1, name: 'Senior Backend Engineer (Node.js)' })).toBeVisible();
  await expect(page.getByText('92% match')).toBeVisible({ timeout: 10_000 });
  await shoot(page, 'job');

  await page.goto('/applications');
  await expect(page.getByText('Orbital Pay').first()).toBeVisible();
  await shoot(page, 'tracker');
});
