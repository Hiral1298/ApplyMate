import { expect, test } from '@playwright/test';
import { MOCK, mockRequests, mockState, watchErrors } from './helpers';

const jobText = `Senior Node.js Developer
Acme Fintech Pvt Ltd, Ahmedabad
Build payment APIs with NestJS and TypeScript. Send your CV to priya.recruiter@acmefintech.example`;
const link = 'https://www.linkedin.com/jobs/view/1234567890';

test.describe('Add job page (/add-job)', () => {
  test('extracts, lets the user edit the preview, saves, and never opens the link', async ({ page, request }) => {
    await mockState(request);
    const errors = watchErrors(page);
    const outside: string[] = [];
    page.on('request', (req) => { if (/linkedin\.com|naukri\.com/.test(req.url())) outside.push(req.url()); });

    await page.goto('/');
    await page.getByRole('link', { name: 'Add job' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Add a job' })).toBeVisible();
    await page.getByLabel('Job text (required)').fill(jobText);
    await page.getByLabel('Link (optional)').fill(link);
    await page.getByRole('button', { name: 'Extract details' }).click();

    const preview = page.getByRole('region', { name: 'Job preview' });
    await expect(preview.getByLabel('Title')).toHaveValue('Senior Node.js Developer');
    await expect(preview.getByLabel('Recruiter email')).toHaveValue('priya.recruiter@acmefintech.example');
    await expect(preview.getByLabel('Skills (comma separated)')).toHaveValue('Node.js, NestJS');
    await expect(preview.getByLabel('Salary min')).toHaveValue('2500000');

    await preview.getByLabel('Title').fill('Senior Node.js Developer (Payments)');
    await preview.getByLabel('Skills (comma separated)').fill('Node.js, NestJS, PostgreSQL');
    await preview.getByRole('button', { name: 'Save job' }).click();

    const saved = page.getByRole('region', { name: 'Saved job' });
    await expect(saved.getByText('Saved: Senior Node.js Developer (Payments) · Acme Fintech Pvt Ltd')).toBeVisible();
    await expect(saved.getByText('India OK', { exact: true })).toBeVisible();
    await expect(saved.getByText('Match scoring is queued with local AI.')).toBeVisible();

    const sent = await (await request.get(`${MOCK}/__mock/saved`)).json() as Array<Record<string, unknown>>;
    expect(sent).toEqual([expect.objectContaining({ text: jobText, link, title: 'Senior Node.js Developer (Payments)', skills: ['Node.js', 'NestJS', 'PostgreSQL'], salaryMin: 2500000, salaryMax: 3500000 })]);

    await saved.getByRole('link', { name: /Open the job/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Senior Node.js Developer (Payments)' })).toBeVisible();
    expect(outside).toEqual([]);
    errors.assertNone();
  });

  test('blocks short text before calling the backend', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/add-job');
    await page.getByLabel('Job text (required)').fill('Node dev');
    await page.getByRole('button', { name: 'Extract details' }).click();
    await expect(page.getByText('Paste the full job text (at least 40 characters).')).toBeVisible();
    expect((await mockRequests(request)).some((r) => r.path === '/manual-jobs/extract')).toBe(false);
  });

  test('shows server validation errors and does not save', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/add-job');
    await page.getByLabel('Job text (required)').fill(jobText);
    await page.getByRole('button', { name: 'Extract details' }).click();
    const preview = page.getByRole('region', { name: 'Job preview' });
    await preview.getByLabel('Recruiter email').fill('not-an-email@x');
    await preview.getByLabel('Title').fill('');
    await preview.getByRole('button', { name: 'Save job' }).click();
    await expect(page.getByText('title: Title is required · recruiterEmail: Recruiter email is not valid')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Saved job' })).toHaveCount(0);
  });

  test('says when fields were read by simple rules because Ollama is down', async ({ page, request }) => {
    await mockState(request, { extractMode: 'rules' });
    await page.goto('/add-job');
    await page.getByLabel('Job text (required)').fill(jobText);
    await page.getByRole('button', { name: 'Extract details' }).click();
    await expect(page.getByText('read by simple rules')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Warnings' })).toContainText('Local AI was not available');
  });
});
