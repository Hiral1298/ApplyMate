import type { NormalizedJob } from '../job-source.interface.js';
import { runMode, stepBudgetMs } from '../../common/run-mode.js';
import { MemoryRefreshRunStore } from './refresh-runs.store.js';
import { RefreshController } from './refresh.controller.js';
import { RefreshService } from './refresh.service.js';

// Refresh as short steps (D-043). The store is the in-memory one; the
// Postgres claim statement is checked against the real database separately.
const job = (source: string, externalId: string): NormalizedJob => ({
  source, externalId, kind: 'POST', title: 'Senior Backend Developer (Node.js)', company: 'Example', location: null,
  locationRestrictions: ['India'], timezoneRestrictions: [], isRemote: true, description: 'Node.js', applyUrl: 'https://example.com/apply',
  sourceUrl: 'https://example.com/job', visaFilterMatched: false, salaryMin: null, salaryMax: null, currency: null, salaryPeriod: null,
  languageCode: 'eng', isEnglish: true, postedAt: new Date('2026-12-27T00:00:00Z'), expiresAt: null,
});

function setup() {
  let clock = new Date('2026-12-28T10:00:00Z');
  const store = new MemoryRefreshRunStore(() => clock);
  const repository = {
    wantedRoleFamilies: vi.fn(async () => ['node-backend']),
    findBySourceExternalId: vi.fn(async () => null),
    upsert: vi.fn(async () => ({ id: '1' })),
  };
  // Himalayas runs one search per step.
  const himalayas = {
    name: 'himalayas',
    parts: vi.fn(() => ['node.js', 'backend']),
    fetchJobs: vi.fn(async (_since: Date, options?: { part?: string }) => [job('himalayas', `h-${options?.part}`)]),
  };
  const board = (name: string) => ({ name, fetchJobs: vi.fn(async () => [] as NormalizedJob[]) });
  const remotive = { name: 'remotive', minIntervalMs: 6 * 60 * 60 * 1000, fetchJobs: vi.fn(async () => [job('remotive', 'r-1')]) };
  const duplicates = { markDuplicates: vi.fn(async () => ({ groups: 0, marked: 0 })) };
  const service = new RefreshService(
    repository as never, himalayas as never, board('arbeitnow') as never, board('greenhouse') as never, board('lever') as never,
    board('ashby') as never, board('workable') as never, board('smartrecruiters') as never, duplicates as never, [remotive as never], store,
  );
  service.now = () => clock;
  const advance = (ms: number) => { clock = new Date(clock.getTime() + ms); };
  return { service, store, himalayas, remotive, duplicates, repository, advance };
}

const HOUR = 60 * 60 * 1000;

describe('Refresh steps', () => {
  it('splits a pass into parts and runs one part per step, Himalayas one search at a time', async () => {
    const { service, himalayas, duplicates, repository } = setup();
    const first = await service.step({ start: 'always' });
    expect(first).toMatchObject({ ran: 'himalayas#node.js', done: 1, total: 9, finished: false, runMode: 'server' });
    expect(himalayas.fetchJobs).toHaveBeenCalledWith(expect.any(Date), { roles: ['node-backend'], part: 'node.js' });
    expect(repository.upsert).toHaveBeenCalledTimes(1);

    const ran = [first.ran];
    let step = first;
    while (!step.finished) { step = await service.step({ start: 'never' }); ran.push(step.ran); }
    expect(ran).toEqual(['himalayas#node.js', 'himalayas#backend', 'arbeitnow', 'remotive', 'greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters']);
    expect(step).toMatchObject({ done: 9, total: 9, finished: true });
    // The duplicate check runs once, after the last part.
    expect(duplicates.markDuplicates).toHaveBeenCalledTimes(1);
    expect(step.duplicates).toEqual({ groups: 0, marked: 0 });

    // The parts add up to the old refresh result.
    const result = await service.resultOf(step.runId!);
    expect(result.sources.himalayas).toEqual({ new: 2, updated: 0, failed: 0 });
    expect(result.funnel?.himalayas.saved).toBe(2);
    expect(result.progress).toMatchObject({ done: 9, total: 9, finished: true });
  });

  it('starts a pass on its own only every 6 hours, and skips Remotive until its 6 hours have passed', async () => {
    const { service, remotive, advance } = setup();
    await service.refresh('user');
    expect(remotive.fetchJobs).toHaveBeenCalledTimes(1);

    advance(1 * HOUR);
    expect(await service.step({ start: 'if-due' })).toMatchObject({ ran: null, finished: true });

    // Pressing Refresh starts a pass at once, but Remotive is left out (at most once in 6 hours).
    const forced = await service.refresh('user');
    expect(Object.keys(forced.sources)).not.toContain('remotive');
    expect(remotive.fetchJobs).toHaveBeenCalledTimes(1);

    advance(6 * HOUR);
    const due = await service.step({ start: 'if-due', trigger: 'job list' });
    expect(due.ran).toBe('himalayas#node.js');
    let step = due;
    while (!step.finished) step = await service.step({ start: 'never' });
    expect(remotive.fetchJobs).toHaveBeenCalledTimes(2);
  });

  it('gives up a pass whose step was stopped (a Vercel timeout), so a new one can start', async () => {
    const { service, store, advance } = setup();
    const run = await store.create(['himalayas#node.js', 'arbeitnow'], ['node-backend'], 'cron');
    await store.claim(run); // claimed, never finished: the function was stopped
    advance(10 * 60 * 1000);
    expect(await service.status()).toMatchObject({ runId: run.id, finished: false, done: 0, total: 2 });
    advance(6 * 60 * 1000);
    expect(await service.status()).toMatchObject({ runId: run.id, finished: true });
    advance(6 * HOUR);
    const next = await service.step({ start: 'if-due' });
    expect(next.runId).not.toBe(run.id);
  });

  it('keeps a pass that waits between Vercel schedule calls (up to 30 min apart) and gives it up after 45 idle minutes', async () => {
    const { service, store, advance } = setup();
    const run = await store.create(['himalayas#node.js', 'himalayas#backend', 'arbeitnow'], ['node-backend'], 'cron');
    await service.step({ start: 'never' }); // first part done, nothing stuck
    advance(30 * 60 * 1000); // every 15 min with up to 15 min of jitter (D-046)
    expect(await service.status()).toMatchObject({ runId: run.id, finished: false, done: 1, total: 3 });
    const next = await service.step({ start: 'if-due' });
    expect(next).toMatchObject({ runId: run.id, done: 2, total: 3 });
    advance(46 * 60 * 1000);
    expect(await service.status()).toMatchObject({ runId: run.id, finished: true, done: 2 });
  });

  it('a request with no time left returns after one step, unfinished; the page continues with steps', async () => {
    const { service } = setup();
    const result = await service.refresh('user', { budgetMs: 0 });
    expect(result.progress).toMatchObject({ done: 1, total: 9, finished: false });
  });

  it('serverless: nothing runs in the background on start', () => {
    const { service, himalayas } = setup();
    vi.stubEnv('RUN_MODE', 'serverless');
    try {
      service.onModuleInit();
      expect(himalayas.fetchJobs).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      service.onModuleDestroy();
    }
  });
});

describe('Run mode', () => {
  it('is serverless on Vercel unless RUN_MODE says otherwise, with a 200 s step budget there', () => {
    expect(runMode({})).toBe('server');
    expect(runMode({ VERCEL: '1' })).toBe('serverless');
    expect(runMode({ VERCEL: '1', RUN_MODE: 'server' })).toBe('server');
    expect(stepBudgetMs({})).toBe(Number.POSITIVE_INFINITY);
    expect(stepBudgetMs({ VERCEL: '1' })).toBe(200_000);
    expect(stepBudgetMs({ VERCEL: '1', STEP_BUDGET_MS: '50000' })).toBe(50_000);
  });
});

describe('Daily cron route', () => {
  const service = () => ({ refresh: vi.fn(async () => ({ sources: {}, progress: { runId: 'run-1', done: 3, total: 9, finished: false, startedAt: null, finishedAt: null } })) });

  afterEach(() => vi.unstubAllEnvs());

  it('does not exist without CRON_SECRET, and refuses a wrong secret', async () => {
    const refresh = service();
    const controller = new RefreshController(refresh as never);
    vi.stubEnv('CRON_SECRET', '');
    await expect(controller.cron('Bearer anything')).rejects.toMatchObject({ status: 404 });
    vi.stubEnv('CRON_SECRET', 'test-cron-secret');
    await expect(controller.cron('Bearer wrong')).rejects.toMatchObject({ status: 401 });
    await expect(controller.cron(undefined)).rejects.toMatchObject({ status: 401 });
    expect(refresh.refresh).not.toHaveBeenCalled();
  });

  it('with the secret, starts a pass if one is due and runs steps for the time it has', async () => {
    const refresh = service();
    vi.stubEnv('CRON_SECRET', 'test-cron-secret');
    await expect(new RefreshController(refresh as never).cron('Bearer test-cron-secret')).resolves.toMatchObject({ done: 3, total: 9 });
    expect(refresh.refresh).toHaveBeenCalledWith('cron', { onlyIfDue: true });
  });
});
