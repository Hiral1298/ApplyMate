import { expect, test } from '@playwright/test';
import { leaveAndReturn, mockRequests, mockState, watchErrors } from './helpers';

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const app = (id: string, jobId: string, status: string, followUpDate: string | null) => ({ id, jobId, status, appliedAt: new Date().toISOString(), followUpDate, notes: null });
const extraJob = { id: 'job-third', title: 'AI Backend Engineer', company: 'Gamma', location: 'Bengaluru', locationRestrictions: ['India'], isRemote: false, source: 'manual', sourceUrl: '', applyUrl: '', postedAt: new Date().toISOString(), matchScore: null, eligibilityLabel: 'India OK', trustLabel: 'Check carefully', description: '<p>x</p>' };

test.describe('Applications page (/applications)', () => {
  test('lists overdue follow-ups first and marks them', async ({ page, request }) => {
    await mockState(request);
    await request.post('http://localhost:3105/__mock/state', { data: { applications: [app('a1', 'job-scored', 'applied', day(5)), app('a2', 'job-unscored', 'interview', day(-3))] } });
    const errors = watchErrors(page);
    await page.goto('/applications');
    const rows = page.getByRole('list', { name: 'Applications', exact: true }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAccessibleName('Backend Developer (TypeScript) at Careem');
    await expect(rows.nth(0)).toContainText(`Follow-up overdue · ${day(-3)}`);
    await expect(rows.nth(1)).toContainText(`Follow up · ${day(5)}`);
    await expect(page.getByRole('list', { name: 'Applications by status' })).toContainText('1 Applied');
    errors.assertNone();
  });

  test('changes status, sets a follow-up date that moves the job to the top, and saves notes', async ({ page, request }) => {
    await mockState(request);
    await request.post('http://localhost:3105/__mock/state', { data: { applications: [app('a1', 'job-scored', 'applied', day(5)), app('a2', 'job-unscored', 'saved', null)] } });
    await page.goto('/applications');
    const careem = page.getByRole('listitem', { name: 'Backend Developer (TypeScript) at Careem' });
    await careem.getByLabel('Status').selectOption('replied');
    await expect(page.getByText('Status changed to Replied.')).toBeVisible();
    await careem.getByLabel('Follow-up date').fill(day(-1));
    await expect(page.getByText(`Follow-up set for ${day(-1)}.`)).toBeVisible();
    const rows = page.getByRole('list', { name: 'Applications', exact: true }).getByRole('listitem');
    await expect(rows.nth(0)).toHaveAccessibleName('Backend Developer (TypeScript) at Careem');
    await expect(rows.nth(0)).toContainText('Follow-up overdue');
    await careem.getByLabel('Notes').fill('Recruiter asked for notice period');
    await careem.getByLabel('Status').focus();
    await expect(page.getByText('Notes saved.')).toBeVisible();
    // A closed process is never overdue.
    await careem.getByLabel('Status').selectOption('rejected');
    await expect(rows.nth(1)).toHaveAccessibleName('Backend Developer (TypeScript) at Careem');
    await expect(rows.nth(1)).not.toContainText('overdue');
    const calls = (await mockRequests(request)).filter((r) => r.method === 'PUT' || r.method === 'PATCH').map((r) => `${r.method} ${r.path}`);
    expect(calls).toEqual(['PUT /applications/job-unscored/status', 'PATCH /applications/job-unscored', 'PATCH /applications/job-unscored', 'PUT /applications/job-unscored/status']);
  });

  test('empty tracker explains how to add jobs', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/applications');
    await expect(page.getByText('No applications yet.')).toBeVisible();
  });

  test('job details: Apply then "Did you apply?" yes marks it applied', async ({ page, request, context }) => {
    await mockState(request);
    await context.route(/^https:\/\/example\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>apply</p>' }));
    await page.goto('/jobs/job-scored');
    const popup = page.waitForEvent('popup');
    await page.getByRole('link', { name: 'Apply', exact: true }).click();
    await (await popup).close();
    await leaveAndReturn(page);
    await page.getByRole('dialog', { name: 'Did you apply?' }).getByRole('button', { name: 'Yes, I applied' }).click();
    await expect(page.getByTestId('application-status')).toHaveText('Tracked: Applied');
    await page.goto('/applications');
    await expect(page.getByRole('listitem', { name: 'Senior Node.js Engineer at Acme Remote' })).toContainText(`Follow up · ${day(7)}`);
  });

  test('a job without an apply link (pasted by hand) says so', async ({ page, request }) => {
    await mockState(request);
    await request.post('http://localhost:3105/__mock/state', { data: { jobs: [extraJob] } });
    await page.goto('/jobs/job-third');
    await expect(page.getByText('No apply link saved for this job.')).toBeVisible();
  });
});
