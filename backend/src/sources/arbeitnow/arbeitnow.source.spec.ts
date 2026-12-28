import { onTestFinished, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { ArbeitnowSource } from './arbeitnow.source.js';

describe('ArbeitnowSource', () => {
  it('maps saved visa-fixture fields and Unix seconds', async () => {
    // The fixture was saved on 21-22 Dec 2026; the source keeps 7 days, so pin "now" (issue I-038).
    vi.useFakeTimers({ now: new Date('2026-12-22T00:00:00Z'), toFake: ['Date'] });
    onTestFinished(() => { vi.useRealTimers(); });
    const raw = await readFile('test/fixtures/arbeitnow-visa-sponsorship-page-1.json', 'utf8');
    const source = new ArbeitnowSource(async () => new Response(raw, { status: 200 }));

    const cutoff = new Date('2026-12-14T00:00:00Z');
    const jobs = await source.fetchJobs(cutoff);

    expect(jobs.length).toBeGreaterThan(0);
    expect(jobs[0].source).toBe('arbeitnow');
    expect(jobs[0].externalId).toBeTruthy();
    expect(jobs[0].visaFilterMatched).toBe(true);
    expect(jobs[0].postedAt.toISOString()).toMatch(/Z$/);
    expect(jobs[0].applyUrl).toBeTruthy();
    expect(jobs.every((job) => job.postedAt >= cutoff)).toBe(true);
  });

  it('follows links.next and stops on the 7-day limit', async () => {
    const now = Date.now();
    const recent = Math.floor(now / 1000) - 60 * 60;
    const old = Math.floor(now / 1000) - 8 * 24 * 60 * 60;
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      const body = call === 1
        ? { data: [{ slug: 'recent', title: 'Recent', company_name: 'A', created_at: recent, url: 'https://example.com/recent' }], links: { next: 'https://example.com/page-2' } }
        : { data: [{ slug: 'old', title: 'Old', company_name: 'B', created_at: old }], links: { next: null } };
      return new Response(JSON.stringify(body), { status: 200 });
    });

    const jobs = await new ArbeitnowSource(fetchImpl)
      .fetchJobs(new Date(now - 14 * 24 * 60 * 60 * 1000));

    expect(jobs.map((job) => job.externalId)).toEqual(['recent']);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
