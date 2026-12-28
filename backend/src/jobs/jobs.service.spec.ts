import { JobsService } from './jobs.service.js';
import { ROLE_FAMILIES } from './role-families.js';

/** A profile that admits every role (mid level, every place), so older tests check only what they are about. */
const everyRole = { roles: [...ROLE_FAMILIES], seniority: 'mid', workModes: ['india', 'visa', 'uae'], country: 'IN', onboarded: true };
const profiles = (profile: Record<string, unknown> = everyRole) => ({ get: vi.fn(async () => profile) });

const eligibilityTrust = {
  eligibility: vi.fn(() => 'India OK'),
  eligibilityEvidence: vi.fn(() => 'India'),
  trust: vi.fn(() => ({ label: 'Looks genuine', reasons: ['Known source API'] })),
};

/** A repository fake: these rows, and this user's scores (none by default). */
const repo = (rows: unknown[] = [], scores: Record<string, number> = {}) => ({
  findMany: vi.fn(async (_userId: string, _args: unknown) => rows),
  countWhere: vi.fn(async () => rows.length),
  scores: vi.fn(async () => new Map(Object.entries(scores).map(([jobId, score]) => [jobId, { score, matchedSkills: [], missingSkills: [], reason: '', status: 'ok' }]))),
});

describe('JobsService', () => {
  it('applies role, source, kind and pagination filters', async () => {
    const repository = repo();
    const service = new JobsService(repository as never, eligibilityTrust as never, profiles() as never);
    const result = await service.findAll('local', { date: '7d', role: 'NestJS', source: 'Himalayas', kind: 'POST', page: 2, limit: 10 });
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 0 });
  });

  it('sends salaries as numbers, not Decimal strings', async () => {
    const { Prisma } = await import('@prisma/client');
    const row = { title: 'Backend Engineer', id: '1', source: 'manual', location: 'Ahmedabad', locationRestrictions: [], description: '', visaFilterMatched: false, company: 'A', applyUrl: '', sourceUrl: '', salaryMin: new Prisma.Decimal('2500000'), salaryMax: new Prisma.Decimal('3500000.50') };
    const result = await new JobsService(repo([row]) as never, eligibilityTrust as never, profiles() as never).findAll('local', { date: '7d' });
    expect(JSON.parse(JSON.stringify(result.data[0]))).toMatchObject({ salaryMin: 2500000, salaryMax: 3500000.5 });
    const unsalaried = await new JobsService(repo([{ ...row, salaryMin: null, salaryMax: null }]) as never, eligibilityTrust as never, profiles() as never).findAll('local', { date: '7d' });
    expect(unsalaried.data[0]).toMatchObject({ salaryMin: null, salaryMax: null });
  });

  it('defaults to page 1 and limit 20', async () => {
    const service = new JobsService(repo() as never, eligibilityTrust as never, profiles() as never);
    const result = await service.findAll('local', { date: 'today', page: 0, limit: 0 });
    expect(result.meta).toEqual({ page: 1, limit: 20, total: 0 });
  });

  it('hides not-eligible jobs unless showIneligible is true', async () => {
    const row = { title: 'Backend Engineer', id: '1', source: 'arbeitnow', location: null, locationRestrictions: [], description: 'No sponsorship available', visaFilterMatched: true, company: 'Example', applyUrl: 'https://example.com', sourceUrl: 'https://example.com' };
    const repository = repo([row]);
    const realEligibilityTrust = {
      eligibility: vi.fn(() => 'not eligible'),
      eligibilityEvidence: vi.fn(() => 'No sponsorship available'),
      trust: vi.fn(() => ({ label: 'Check carefully', reasons: ['Could not confirm'] })),
    };
    const service = new JobsService(repository as never, realEligibilityTrust as never, profiles() as never);
    expect((await service.findAll('local', { date: 'today', showIneligible: false })).data).toEqual([]);
    expect((await service.findAll('local', { date: 'today', showIneligible: true })).data).toHaveLength(1);
  });

  it('sorts by this user\'s match score with unscored jobs last and never caps the rows read', async () => {
    // Rows come newest first; scores belong to the user, so sorting happens after reading them.
    const rows = ['new', 'mid', 'old', 'oldest'].map((id) => ({ id, title: 'Backend Engineer', source: 'himalayas', location: null, locationRestrictions: [], description: '', visaFilterMatched: false, company: 'A', applyUrl: 'https://a', sourceUrl: 'https://a' }));
    const repository = repo(rows, { mid: 60, old: 90, oldest: 60 });
    const result = await new JobsService(repository as never, eligibilityTrust as never, profiles() as never).findAll('user-a', { date: '7d', sort: 'match' });
    expect(result.data.map((job) => [job.id, job.matchScore])).toEqual([['old', 90], ['mid', 60], ['oldest', 60], ['new', null]]);
    const [userId, args] = repository.findMany.mock.calls[0] as unknown as [string, { orderBy: unknown; take?: number }];
    expect(userId).toBe('user-a');
    expect(args.orderBy).toEqual([{ postedAt: 'desc' }]);
    expect(args.take).toBeUndefined();
    expect(repository.scores).toHaveBeenCalledWith('user-a', ['new', 'mid', 'old', 'oldest']);
  });

  it('reads only shared jobs and the user\'s own pasted jobs', async () => {
    const repository = repo();
    await new JobsService(repository as never, eligibilityTrust as never, profiles() as never).findAll('user-a', { date: '7d' });
    const where = (repository.findMany.mock.calls[0] as unknown as [string, { where: { AND: unknown[] } }])[1].where;
    expect(where.AND).toContainEqual({ OR: [{ ownerUserId: null }, { ownerUserId: 'user-a' }] });
  });

  it('counts the total after the eligibility filter, across more than 500 rows', async () => {
    const rows = Array.from({ length: 620 }, (_, i) => ({ title: 'Backend Engineer', id: String(i), source: 'himalayas', location: null, locationRestrictions: [], description: '', visaFilterMatched: false, company: 'A', applyUrl: 'https://a', sourceUrl: 'https://a' }));
    const filter = { ...eligibilityTrust, eligibility: vi.fn((job: { title: 'Backend Engineer', id: string }) => (Number(job.id) % 2 ? 'not eligible' : 'India OK')) };
    const result = await new JobsService(repo(rows) as never, filter as never, profiles() as never).findAll('local', { date: '7d', page: 2, limit: 100 });
    expect(result.meta.total).toBe(310);
    expect(result.data).toHaveLength(100);
    expect(result.data[0].id).toBe('200');
  });

  it('a hiring-system source filter also matches its company boards', async () => {
    const repository = repo();
    const service = new JobsService(repository as never, eligibilityTrust as never, profiles() as never);
    await service.findAll('local', { date: '7d', source: 'greenhouse' });
    await service.findAll('local', { date: '7d', source: 'greenhouse:careem' });
    const whereOf = (call: number) => (repository.findMany.mock.calls[call] as unknown as [string, { where: { OR: unknown } }])[1].where.OR;
    expect(whereOf(0)).toEqual([{ source: { equals: 'greenhouse', mode: 'insensitive' } }, { source: { startsWith: 'greenhouse:', mode: 'insensitive' } }]);
    expect(whereOf(1)).toEqual([{ source: { equals: 'greenhouse:careem', mode: 'insensitive' } }]);
  });

  describe('profile (D-041)', () => {
    const job = (id: string, title: string, extra: Record<string, unknown> = {}) => ({ id, title, source: 'himalayas', location: null, locationRestrictions: [], description: '', visaFilterMatched: false, company: 'A', applyUrl: 'https://a', sourceUrl: 'https://a', ...extra });
    const rows = [
      job('node', 'Senior Node.js Engineer'),
      job('front', 'Senior Frontend Engineer'),
      job('junior', 'Junior Backend Developer'),
      job('uae', 'Backend Engineer', { location: 'Dubai, United Arab Emirates' }),
      job('pasted', 'Office Manager', { source: 'manual', ownerUserId: 'user-a' }),
    ];
    // Real eligibility rules, so the place filter is checked end to end.
    const labels = { ...eligibilityTrust, eligibility: vi.fn((row: { id: string }) => (row.id === 'uae' ? 'Visa by employer (UAE)' : 'India OK')) };
    const list = async (profile: Record<string, unknown>, query: Record<string, unknown> = {}) =>
      (await new JobsService(repo(rows) as never, labels as never, profiles(profile) as never).findAll('user-a', { date: '7d', ...query })).data.map((row) => row.id);

    it('two users with different profiles see different jobs', async () => {
      const backendSenior = { roles: ['node-backend'], seniority: 'senior', workModes: ['india'] };
      const frontendSenior = { roles: ['frontend'], seniority: 'senior', workModes: ['india', 'uae'] };
      expect(await list(backendSenior)).toEqual(['node', 'pasted']);
      expect(await list(frontendSenior)).toEqual(['front', 'pasted']);
    });

    it('level and places: a junior sees junior roles, UAE jobs need the UAE choice', async () => {
      expect(await list({ roles: ['backend'], seniority: 'junior', workModes: ['india'] })).toEqual(['junior', 'pasted']);
      expect(await list({ roles: ['backend'], seniority: 'mid', workModes: ['india', 'uae'] })).toEqual(['node', 'uae', 'pasted']);
    });

    it('"Show not eligible" shows other places too, but still only the chosen roles and level', async () => {
      expect(await list({ roles: ['backend'], seniority: 'senior', workModes: ['india'] }, { showIneligible: true })).toEqual(['node', 'uae', 'pasted']);
    });
  });
});
