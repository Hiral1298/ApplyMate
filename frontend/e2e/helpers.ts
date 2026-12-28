import { expect, type Page, type APIRequestContext } from '@playwright/test';

export const MOCK = 'http://localhost:3105';

export async function mockState(request: APIRequestContext, state: Record<string, unknown> = {}) {
  await request.post(`${MOCK}/__mock/reset`);
  if (Object.keys(state).length > 0) await request.post(`${MOCK}/__mock/state`, { data: state });
}

export async function mockRequests(request: APIRequestContext): Promise<Array<{ method: string; path: string; query: Record<string, string>; size: number; contentType: string }>> {
  return (await request.get(`${MOCK}/__mock/requests`)).json();
}

/** Fails the test on React hydration errors or uncaught page errors. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydrat|did not match|Minified React error/i.test(message.text())) errors.push(message.text());
  });
  return { assertNone: () => expect(errors).toEqual([]) };
}

/** Simulates switching to another tab and back (fires visibilitychange twice). */
export async function leaveAndReturn(page: Page) {
  await page.evaluate(() => {
    const set = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    set('hidden');
    set('visible');
  });
}
