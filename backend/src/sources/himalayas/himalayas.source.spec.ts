import { readFile } from 'node:fs/promises';
import { HIMALAYAS_MAX_PAGES, HIMALAYAS_SEARCHES, HimalayasSource, himalayasSearchesFor } from './himalayas.source.js';

describe('HimalayasSource', () => {
  it('maps saved fixture fields and Unix seconds to UTC dates', async () => {
    // The source also drops jobs older than 7 days from now, so pin "now" to
    // the day after the fixture was saved (its newest job is 21 Dec 2026).
    vi.useFakeTimers({ now: new Date('2026-12-22T00:00:00Z'), toFake: ['Date'] });
    onTestFinished(() => { vi.useRealTimers(); });
    const raw = await readFile('test/fixtures/himalayas-search-india-page-1.json', 'utf8');
    const response = JSON.parse(raw) as { jobs: any[] };
    // Page 1 is the saved response; page 2 is empty, which ends the search.
    const fetchImpl = vi.fn(async (input: string | URL | Request) =>
      new URL(input instanceof Request ? input.url : input.toString()).searchParams.get('page') === '1'
        ? new Response(raw, { status: 200 })
        : new Response(JSON.stringify({ jobs: [] }), { status: 200 }));
    const source = new HimalayasSource(fetchImpl as never, ['node.js'], 0);

    const since = new Date('2026-12-14T00:00:00Z');
    const jobs = await source.fetchJobs(since);

    expect(jobs.length).toBeGreaterThan(0);
    expect(jobs[0].externalId).toContain('himalayas.app/companies/');
    expect(jobs[0].postedAt.toISOString()).toMatch(/Z$/);
    expect(jobs.every((job) => Array.isArray(job.locationRestrictions))).toBe(true);
    expect(jobs.every((job) => Array.isArray(job.timezoneRestrictions))).toBe(true);

    const fixtureJob = response.jobs.find((job) =>
      typeof job.pubDate === 'number' &&
      new Date(job.pubDate * 1000) >= since,
    );
    expect(fixtureJob).toBeDefined();
    expect(jobs.find((job) => job.externalId === fixtureJob?.guid)?.title)
      .toBe(fixtureJob?.title);
  });

  // sort=recent is not date order (24 Dec 2026: "backend engineer" had recent jobs on
  // page 7 after an all-old page 3), so an all-old page must not end the search.
  it('skips old jobs, keeps paging past an all-old page, and stops at the first empty page', async () => {
    const now = Date.now();
    const recent = Math.floor(now / 1000) - 24 * 60 * 60;
    const old = Math.floor(now / 1000) - 8 * 24 * 60 * 60;
    const responses = [
      {
        jobs: [
          { guid: 'recent', title: 'Recent', companyName: 'A', pubDate: recent, locationRestrictions: [] },
          { guid: 'old', title: 'Old', companyName: 'A', pubDate: old, locationRestrictions: [] },
          { guid: 'recent-2', title: 'Recent 2', companyName: 'B', pubDate: recent + 100, locationRestrictions: ['India'] },
        ],
      },
      { jobs: [{ guid: 'old-2', title: 'Old 2', companyName: 'C', pubDate: old, locationRestrictions: [] }] },
      { jobs: [{ guid: 'late-recent', title: 'Late Recent', companyName: 'D', pubDate: recent, locationRestrictions: [], categories: ['Node.js-Developer'] }] },
      { jobs: [] },
    ];
    let call = 0;
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify(responses[Math.min(call++, 3)]), { status: 200 }),
    );
    const source = new HimalayasSource(fetchImpl, ['node.js'], 0);

    const jobs = await source.fetchJobs(new Date(now - 14 * 24 * 60 * 60 * 1000));

    expect(jobs.map((job) => job.externalId)).toEqual(['recent', 'recent-2', 'late-recent']);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(source.lastSearchReport[0]).toMatchObject({ pages: 3, recent: 3 });
    expect(source.lastStats).toMatchObject({ fetched: 5, tooOld: 2 });
    expect(jobs.find((job) => job.externalId === 'late-recent')?.tags).toEqual(['Node.js-Developer']);
  });

  it('stops at the page cap and reports it', async () => {
    const recent = Math.floor(Date.now() / 1000) - 3600;
    let call = 0;
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ jobs: [{ guid: `g${call++}`, title: 'Backend Engineer', companyName: 'A', pubDate: recent, locationRestrictions: [] }] }), { status: 200 }));
    const source = new HimalayasSource(fetchImpl, ['node.js'], 0);
    const jobs = await source.fetchJobs(new Date(Date.now() - 7 * 864e5));
    expect(fetchImpl).toHaveBeenCalledTimes(HIMALAYAS_MAX_PAGES);
    expect(jobs).toHaveLength(HIMALAYAS_MAX_PAGES);
    expect(source.lastSearchReport[0]).toMatchObject({ pages: HIMALAYAS_MAX_PAGES, capped: true });
  });

  it('runs every search with country=India, includes worldwide jobs, and reports each search', async () => {
    const now = Math.floor(Date.now() / 1000);
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      urls.push(url.toString());
      const q = url.searchParams.get('q');
      const page = url.searchParams.get('page');
      const jobs = page === '1'
        ? [
          { guid: `${q}-india`, title: 'Backend Engineer', companyName: 'A', locationRestrictions: ['India'], pubDate: now - 60 },
          { guid: `${q}-worldwide`, title: 'Node.js Engineer', companyName: 'B', locationRestrictions: [], pubDate: now - 120 },
        ]
        : page === '2'
          ? [{ guid: `${q}-old`, title: 'Old', companyName: 'C', locationRestrictions: [], pubDate: now - 9 * 86400 }]
          : [];
      return new Response(JSON.stringify({ jobs }), { status: 200 });
    });
    const source = new HimalayasSource(fetchImpl as never, ['node.js', 'typescript'], 0);
    const jobs = await source.fetchJobs(new Date(Date.now() - 7 * 864e5));

    expect(urls.every((url) => new URL(url).searchParams.get('country') === 'India')).toBe(true);
    expect(jobs.map((job) => job.externalId).sort()).toEqual(['node.js-india', 'node.js-worldwide', 'typescript-india', 'typescript-worldwide']);
    expect(jobs.find((job) => job.externalId === 'node.js-worldwide')?.isRemote).toBe(true);
    expect(source.lastSearchReport).toEqual([
      { search: 'node.js', country: 'India', pages: 2, recent: 2, worldwide: 1 },
      { search: 'typescript', country: 'India', pages: 2, recent: 2, worldwide: 1 },
    ]);
  });

  it('searches only the role families someone picked (D-041); the original roles give the original searches', () => {
    expect(himalayasSearchesFor(['node-backend'])).toEqual(HIMALAYAS_SEARCHES);
    expect(himalayasSearchesFor(['frontend'])).toEqual(['frontend developer', 'react developer']);
    // No repeats: backend and node-backend share "backend developer" and "backend engineer".
    expect(himalayasSearchesFor(['node-backend', 'backend'])).toEqual([...HIMALAYAS_SEARCHES, 'python developer', 'java developer', 'golang']);
  });

  it('runs one search per refresh step, and a failure of every search it ran is an error (I-050)', async () => {
    const fetchImpl = vi.fn(async () => new Response('gone', { status: 404 })); // 404 is not retried
    const source = new HimalayasSource(fetchImpl as never, ['node.js', 'backend', 'nestjs'], 0);
    expect(source.parts([])).toEqual(['node.js', 'backend', 'nestjs']);
    await expect(source.fetchJobs(new Date(0), { part: 'backend' })).rejects.toThrow(/backend page 1/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String((fetchImpl.mock.calls[0] as unknown as [string])[0])).toContain('q=backend');
  });

  it('searches all target roles by default', () => {
    expect(HIMALAYAS_SEARCHES).toEqual(['node.js', 'nestjs', 'typescript', 'backend developer', 'backend engineer', 'full stack', 'ai engineer']);
  });
});
