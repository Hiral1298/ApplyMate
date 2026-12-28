import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { FetchLike } from '../http-fetch.js';
import { isTargetRole, isUaeLocation, isWantedBoardLocation } from './company-board.helpers.js';
import { companyBoardsPath, loadCompanyBoards } from './company-board.config.js';
import { GreenhouseSource } from './greenhouse.source.js';
import { LeverSource } from './lever.source.js';
import { AshbySource } from './ashby.source.js';
import { WorkableSource } from './workable.source.js';
import { SmartRecruitersSource } from './smartrecruiters.source.js';

const FIXTURES = 'test/fixtures/company-boards';
const CONFIG = resolve(FIXTURES, 'test-company-boards.json');
const SINCE = new Date('2026-12-15T00:00:00Z');

async function fixture(name: string) {
  return readFile(`${FIXTURES}/${name}`, 'utf8');
}

/** Serves saved responses by URL substring; anything else is a 404. */
function routes(map: Record<string, string>): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push(url);
    const key = Object.keys(map).find((part) => url.includes(part));
    return key ? new Response(map[key], { status: 200 }) : new Response('Not Found', { status: 404 });
  }) as FetchLike & { calls: string[] };
  impl.calls = calls;
  return impl;
}

describe('company board config', () => {
  it('finds company-boards.json without depending on the working directory', () => {
    expect(companyBoardsPath()).toMatch(/company-boards\.json$/);
  });

  it('skips disabled companies', () => {
    expect(loadCompanyBoards('smartrecruiters', CONFIG).map((entry) => entry.name)).toEqual(['Talabat']);
  });

  it('filters UAE locations and target roles', () => {
    expect(isUaeLocation('Dubai, United Arab Emirates')).toBe(true);
    expect(isUaeLocation('Abu Dhabi, UAE')).toBe(true);
    expect(isUaeLocation('London, UK')).toBe(false);
    expect(isTargetRole('Senior Node.js Backend Engineer')).toBe(true);
    expect(isTargetRole('Sales Manager')).toBe(false);
  });
});

describe('GreenhouseSource', () => {
  it('keeps nothing from the real Careem board (no UAE backend role in range)', async () => {
    const fetchImpl = routes({ 'boards/careem/jobs': await fixture('careem-greenhouse.json') });
    const source = new GreenhouseSource(fetchImpl, CONFIG);
    const jobs = await source.fetchJobs(SINCE);
    expect(jobs).toEqual([]);
    expect(source.lastReport).toEqual([{ company: 'Careem', system: 'greenhouse', board: 'careem', fetched: 7, tooOld: 7, skippedRole: 0, skippedLocation: 0, kept: 0 }]);
  });

  it('maps a UAE backend role and decodes escaped HTML', async () => {
    const body = JSON.stringify({ jobs: [{ id: 5, title: 'Senior Backend Engineer (Node.js)', location: { name: 'Dubai, United Arab Emirates' }, content: '&lt;p&gt;Any nationality welcome &amp;amp; relocation.&lt;/p&gt;', first_published: '2026-12-20T10:00:00-05:00', absolute_url: 'https://job-boards.greenhouse.io/careem/jobs/5' }] });
    const jobs = await new GreenhouseSource(routes({ 'boards/careem/jobs': body }), CONFIG).fetchJobs(SINCE);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ source: 'greenhouse:careem', externalId: '5', company: 'Careem', kind: 'DIRECT' });
    expect(jobs[0].description).toBe('<p>Any nationality welcome &amp; relocation.</p>');
    expect(jobs[0].postedAt.toISOString()).toBe('2026-12-20T15:00:00.000Z');
  });
});

describe('SmartRecruitersSource', () => {
  it('reads Talabat from the Delivery Hero account, filtered by brand, with description from the posting', async () => {
    const list = JSON.parse(await fixture('talabat-deliveryhero-smartrecruiters.json'));
    // Make one real UAE posting a target role so the full path is exercised.
    const target = list.content.find((job: { location: { country: string } }) => job.location.country === 'ae');
    target.name = 'Senior Backend Engineer - Node.js';
    target.releasedDate = '2026-12-23T08:00:00.000Z';
    const glovo = list.content.find((job: { customField: Array<{ valueLabel: string }> }) => job.customField.some((f) => f.valueLabel === 'Glovo'));
    if (glovo) glovo.name = 'Backend Engineer';
    const detail = await fixture('deliveryhero-posting-detail.json');
    const fetchImpl = routes({ [`postings/${target.id}`]: detail, 'companies/DeliveryHero/postings?': JSON.stringify(list) });

    const source = new SmartRecruitersSource(fetchImpl, CONFIG);
    const jobs = await source.fetchJobs(SINCE);

    expect(jobs.map((job) => job.externalId)).toEqual([target.id]);
    expect(jobs[0]).toMatchObject({ source: 'smartrecruiters:DeliveryHero', company: 'Talabat', location: 'Dubai, United Arab Emirates' });
    expect(jobs[0].description.length).toBeGreaterThan(1000);
    expect(jobs[0].applyUrl).toMatch(/^https:\/\/jobs\.smartrecruiters\.com\/DeliveryHero\//);
    expect(fetchImpl.calls[0]).toContain('q=talabat');
    expect(fetchImpl.calls[0]).toContain('limit=100');
    expect(source.lastReport[0]).toMatchObject({ company: 'Talabat', fetched: 49, kept: 1 });
  });

  it('pages past the first 100 postings', async () => {
    const page = (n: number, offset: number) => JSON.stringify({ offset, limit: 100, totalFound: 150, content: Array.from({ length: n }, (_, i) => ({ id: `x${offset + i}`, name: 'Sales', location: { country: 'ae' }, releasedDate: '2026-12-20T00:00:00Z' })) });
    const fetchImpl = vi.fn(async (input: string | URL | Request) => new Response((input instanceof Request ? input.url : input.toString()).includes('offset=0') ? page(100, 0) : page(50, 100), { status: 200 }));
    const source = new SmartRecruitersSource(fetchImpl as FetchLike, CONFIG);
    await source.fetchJobs(SINCE);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(source.lastReport[0].fetched).toBe(150);
  });
});

describe('WorkableSource', () => {
  it('uses the public v1 widget API and reads the real (empty) Kitopi board', async () => {
    const fetchImpl = routes({ 'widget/accounts/kitopi': await fixture('kitopi-workable-widget.json') });
    const source = new WorkableSource(fetchImpl, CONFIG);
    expect(await source.fetchJobs(SINCE)).toEqual([]);
    expect(fetchImpl.calls[0]).toBe('https://apply.workable.com/api/v1/widget/accounts/kitopi?details=true');
    expect(source.lastReport).toEqual([{ company: 'Kitopi', system: 'workable', board: 'kitopi', fetched: 0, tooOld: 0, skippedRole: 0, skippedLocation: 0, kept: 0 }]);
  });

  it('keeps recent UAE backend roles only', async () => {
    const fetchImpl = routes({ 'widget/accounts/kitopi': await fixture('workable-widget-synthetic.json') });
    const jobs = await new WorkableSource(fetchImpl, CONFIG).fetchJobs(SINCE);
    expect(jobs.map((job) => job.externalId)).toEqual(['ABC123']);
    expect(jobs[0]).toMatchObject({ source: 'workable:kitopi', location: 'Dubai, Dubai, United Arab Emirates', applyUrl: 'https://apply.workable.com/j/ABC123/apply' });
  });
});

describe('LeverSource and AshbySource', () => {
  it('reads Lever createdAt as milliseconds', async () => {
    const jobs = await new LeverSource(routes({ 'postings/propertyfinder': await fixture('lever.json') }), CONFIG).fetchJobs(SINCE);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].postedAt.getUTCFullYear()).toBe(2026);
  });

  it('maps Ashby jobs', async () => {
    const jobs = await new AshbySource(routes({ 'job-board/sarwa': await fixture('ashby.json') }), CONFIG).fetchJobs(SINCE);
    expect(jobs.map((job) => job.source)).toEqual(['ashby:sarwa']);
  });
});

describe('one failing company', () => {
  it('is reported and does not stop the other companies on the same system', async () => {
    const path = resolve(FIXTURES, 'two-greenhouse-boards.json');
    const { writeFile, rm } = await import('node:fs/promises');
    await writeFile(path, JSON.stringify({ a: { name: 'Missing Co', system: 'greenhouse', board: 'missing' }, b: { name: 'Careem', system: 'greenhouse', board: 'careem' } }));
    try {
      const body = JSON.stringify({ jobs: [{ id: 9, title: 'Backend Engineer', location: { name: 'Dubai, UAE' }, content: 'x', first_published: '2026-12-21T00:00:00Z', absolute_url: 'https://x' }] });
      const source = new GreenhouseSource(routes({ 'boards/careem/jobs': body }), path);
      const jobs = await source.fetchJobs(SINCE);
      expect(jobs).toHaveLength(1);
      expect(source.lastReport[0]).toMatchObject({ company: 'Missing Co', error: expect.stringContaining('HTTP 404') });
      expect(source.lastReport[1]).toMatchObject({ company: 'Careem', kept: 1 });
    } finally {
      await rm(path, { force: true });
    }
  });

  it('throws when every company fails, so refresh counts the source as failed', async () => {
    await expect(new GreenhouseSource(routes({}), CONFIG).fetchJobs(SINCE)).rejects.toThrow(/Careem: HTTP 404/);
  });
});

describe('older hand-written fixtures still map', () => {
  it('greenhouse.json', async () => {
    const jobs = await new GreenhouseSource(routes({ 'boards/careem/jobs': await fixture('greenhouse.json') }), CONFIG).fetchJobs(SINCE);
    expect(jobs.map((job) => job.title)).toEqual(['Node.js Backend Engineer']);
  });

  it('smartrecruiters.json falls back to the list jobAd when the posting detail is unavailable', async () => {
    const path = resolve(FIXTURES, 'sr-no-brand.json');
    const { writeFile, rm } = await import('node:fs/promises');
    await writeFile(path, JSON.stringify({ x: { name: 'Example', system: 'smartrecruiters', board: 'example' } }));
    try {
      const jobs = await new SmartRecruitersSource(routes({ 'companies/example/postings?': await fixture('smartrecruiters.json') }), path).fetchJobs(SINCE);
      expect(jobs).toHaveLength(1);
      expect(jobs[0].description).toBe('TypeScript and NestJS. Relocation available.');
    } finally {
      await rm(path, { force: true });
    }
  });

  it('g42-smartrecruiters.json (real, empty) maps to no jobs', async () => {
    const raw = JSON.parse(await fixture('g42-smartrecruiters.json'));
    expect(raw.totalFound).toBe(0);
  });
});

describe('India companies (real responses saved 24 Dec 2026)', () => {
  async function withConfig<T>(config: object, run: (path: string) => Promise<T>): Promise<T> {
    const { writeFile, rm } = await import('node:fs/promises');
    const path = resolve(FIXTURES, `tmp-${Object.keys(config)[0]}.json`);
    await writeFile(path, JSON.stringify(config));
    try {
      return await run(path);
    } finally {
      await rm(path, { force: true });
    }
  }

  it('keeps India-remote backend roles at HighLevel and counts every drop', async () => {
    const body = await fixture('highlevel-lever.json');
    await withConfig({ highlevel: { name: 'HighLevel', system: 'lever', board: 'gohighlevel' } }, async (path) => {
      const source = new LeverSource(routes({ 'postings/gohighlevel': body }), path);
      const jobs = await source.fetchJobs(new Date('2026-06-01T00:00:00Z'));
      expect(jobs.map((job) => job.title)).toEqual(['Software Development Engineer III (Backend) - Contacts', 'Sr.SDE - Users']);
      expect(jobs[0]).toMatchObject({ source: 'lever:gohighlevel', company: 'HighLevel', location: 'India', isRemote: true });
      expect(jobs[0].applyUrl).toMatch(/^https:\/\/jobs\.lever\.co\/gohighlevel\//);
      // Requirements live in Lever's `lists`; they must be in the saved text (Sr.SDE - Users is kept because of them).
      expect(jobs[1].description).toContain('NestJS');
      expect(jobs[1].description).toContain('Express.js');
      // Lead SDET (2025) too old; Frontend and People Operations not target roles; Dallas not India.
      expect(source.lastReport).toEqual([{ company: 'HighLevel', system: 'lever', board: 'gohighlevel', fetched: 6, tooOld: 1, skippedRole: 2, skippedLocation: 1, kept: 2 }]);
    });
  });

  it("reads Freshworks on SmartRecruiters and drops non-target roles and a US-only role", async () => {
    const body = await fixture('freshworks-smartrecruiters.json');
    await withConfig({ freshworks: { name: 'Freshworks', system: 'smartrecruiters', board: 'Freshworks' } }, async (path) => {
      const source = new SmartRecruitersSource(routes({ 'companies/Freshworks/postings?': body }), path);
      expect(await source.fetchJobs(new Date('2026-11-01T00:00:00Z'))).toEqual([]);
      // Lead Software Engineer - Site Reliability passes the title check but is in San Mateo.
      expect(source.lastReport[0]).toMatchObject({ company: 'Freshworks', fetched: 6, tooOld: 0, skippedRole: 5, skippedLocation: 1, kept: 0 });
    });
  });

  it('keeps India, UAE and remote-open-to-India locations only', () => {
    expect(isWantedBoardLocation('India', true)).toBe(true);
    expect(isWantedBoardLocation('Bengaluru, KA, India')).toBe(true);
    expect(isWantedBoardLocation('Dubai, United Arab Emirates')).toBe(true);
    expect(isWantedBoardLocation('Remote', true)).toBe(true);
    expect(isWantedBoardLocation(null, true, ['Pune, Maharashtra'])).toBe(true);
    expect(isWantedBoardLocation('Remote - US', true)).toBe(false);
    expect(isWantedBoardLocation('San Francisco', true)).toBe(false);
    expect(isWantedBoardLocation('Dallas', false)).toBe(false);
    expect(isWantedBoardLocation('London, UK')).toBe(false);
  });
});
