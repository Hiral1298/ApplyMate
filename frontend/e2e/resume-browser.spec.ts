import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { mockRequests, mockState, watchErrors } from './helpers';

// Part 6 (D-044): the browser reads the resume and sends only its text.
const fixture = (name: string) => readFileSync(resolve('e2e', 'fixtures', name));
const TEXT = 'Senior Node.js engineer with NestJS, TypeScript and PostgreSQL.';

test.describe('Resume read in the browser', () => {
  for (const [name, mimeType] of [['sample-resume.pdf', 'application/pdf'], ['sample-resume.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']] as const) {
    test(`${name.split('.').pop()!.toUpperCase()}: only the text is sent, never the file`, async ({ page, request }) => {
      await mockState(request);
      const errors = watchErrors(page);
      await page.goto('/resume');
      await page.locator('input[type=file]').setInputFiles({ name, mimeType, buffer: fixture(name) });
      await expect(page.getByTestId('upload-message')).toHaveText('Resume uploaded and active.');
      await expect(page.getByRole('textbox', { name: 'Extracted text' })).toHaveValue(new RegExp(TEXT.replace(/[.+]/g, '\\$&')));
      const sent = (await mockRequests(request)).filter((item) => item.method === 'POST' && item.path.startsWith('/resume'));
      expect(sent.map((item) => [item.path, item.contentType])).toEqual([['/resume/read', 'application/json']]);
      expect(sent[0].size).toBeLessThan(500);
      errors.assertNone();
    });
  }

  test('a file the browser cannot read is sent to the server, which tries', async ({ page, request }) => {
    await mockState(request);
    await page.goto('/resume');
    await page.locator('input[type=file]').setInputFiles({ name: 'odd.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 not really a pdf') });
    await expect(page.getByTestId('upload-message')).toHaveText('Resume uploaded and active.');
    const sent = (await mockRequests(request)).filter((item) => item.method === 'POST' && item.path.startsWith('/resume'));
    expect(sent.map((item) => item.path)).toEqual(['/resume']);
    expect(sent[0].contentType).toMatch(/^multipart\/form-data/);
  });
});
