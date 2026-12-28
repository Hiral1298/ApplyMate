import { fetchJson, HttpFetchError } from './http-fetch.js';

describe('fetchJson', () => {
  it('returns parsed JSON', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    await expect(fetchJson<{ ok: boolean }>('https://example.com/jobs', { fetchImpl }))
      .resolves.toEqual({ ok: true });
  });

  it('retries HTTP 429 and returns the response', async () => {
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return new Response('', { status: 429, headers: { 'retry-after': '0' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await expect(fetchJson<{ ok: boolean }>('https://example.com/jobs', {
      fetchImpl,
      retryDelayMs: 0,
      retries: 2,
    })).resolves.toEqual({ ok: true });
  });

  it('throws HTTP 429 after limited retries', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response('', { status: 429, headers: { 'retry-after': '0' } }),
    );

    await expect(fetchJson('https://example.com/jobs', {
      fetchImpl,
      retryDelayMs: 0,
      retries: 1,
    })).rejects.toBeInstanceOf(HttpFetchError);
  });
});
