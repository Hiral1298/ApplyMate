import { expect, test } from '@playwright/test';
import { mockRequests, mockState, watchErrors } from './helpers';

const pdf = { name: 'new-resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };

test.describe('Resume page (/resume)', () => {
  test('shows the active resume and its text', async ({ page, request }) => {
    await mockState(request);
    const errors = watchErrors(page);
    await page.goto('/resume');
    await expect(page.getByText('Active: resume.pdf')).toBeVisible();
    await expect(page.getByLabel('Extracted text')).toHaveValue('Node.js NestJS PostgreSQL');
    errors.assertNone();
  });

  test('uploads a file as multipart and shows the new text', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    await page.locator('input[type=file]').setInputFiles(pdf);
    await expect(page.getByText('Resume uploaded and active.')).toBeVisible();
    await expect(page.getByText('Active: new-resume.pdf')).toBeVisible();
    await expect(page.getByLabel('Extracted text')).toHaveValue('Uploaded resume text');
    const upload = (await mockRequests(request)).find((r) => r.method === 'POST' && r.path === '/resume');
    expect(upload?.contentType).toMatch(/^multipart\/form-data/);
  });

  test('tells the user to paste text for a scanned PDF', async ({ page, request }) => {
    await mockState(request, { uploadMode: 'scanned' });
    await page.goto('/resume');
    await page.locator('input[type=file]').setInputFiles(pdf);
    await expect(page.getByText(/paste the text below and save/)).toBeVisible();
  });

  test('shows the server reason for a rejected file', async ({ page, request }) => {
    await mockState(request, { uploadMode: 'bad' });
    await page.goto('/resume');
    await page.locator('input[type=file]').setInputFiles(pdf);
    await expect(page.getByText('This file is not a valid PDF file')).toBeVisible();
  });

  test('blocks files over 5 MB before uploading', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    await page.locator('input[type=file]').setInputFiles({ ...pdf, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
    await expect(page.getByText('Resume must be 5 MB or smaller.')).toBeVisible();
    expect((await mockRequests(request)).some((r) => r.method === 'POST' && r.path === '/resume')).toBe(false);
  });

  test('saves edited text and refuses empty text', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    await page.getByLabel('Extracted text').fill('Edited text');
    await page.getByRole('button', { name: 'Save text' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    await page.getByLabel('Extracted text').fill('   ');
    await page.getByRole('button', { name: 'Save text' }).click();
    await expect(page.getByText('Resume text cannot be empty.')).toBeVisible();
  });

  test('the sidebar returns to the job list', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    const sidebar = page.getByRole('complementary', { name: 'Primary navigation' });
    await expect(sidebar.getByRole('link', { name: /Resume/ })).toHaveAttribute('aria-current', 'page');
    await sidebar.getByRole('link', { name: 'ApplyMate home' }).click();
    await expect(page).toHaveURL(/\/$|\/\?/);
  });
  test('shows the upload result right under the upload box, on screen', async ({ page, request }) => {
    await mockState(request, { uploadMode: 'bad' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/resume');
    await page.getByLabel('Resume file').setInputFiles(pdf);
    const message = page.getByTestId('upload-message');
    await expect(message).toHaveText('This file is not a valid PDF file');
    await expect(message).toHaveAttribute('role', 'alert');
    await expect(message).toBeInViewport();

    await mockState(request);
    await page.goto('/resume');
    await page.getByLabel('Resume file').setInputFiles(pdf);
    await expect(message).toHaveText('Resume uploaded and active.');
    await expect(message).toBeInViewport();
  });

  test('uploads the same file again when it is picked a second time', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    const input = page.getByLabel('Resume file');
    await input.setInputFiles(pdf);
    await expect(page.getByTestId('upload-message')).toHaveText('Resume uploaded and active.');
    await expect(input).toHaveValue('');
    await input.setInputFiles(pdf);
    await expect.poll(async () => (await mockRequests(request)).filter((r) => r.method === 'POST' && r.path === '/resume').length).toBe(2);
  });
});
