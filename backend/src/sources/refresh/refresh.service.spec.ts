import { Test, TestingModule } from '@nestjs/testing';
import { JobsRepository } from '../../jobs/jobs.repository.js';
import { ArbeitnowSource } from '../arbeitnow/arbeitnow.source.js';
import { HimalayasSource } from '../himalayas/himalayas.source.js';
import { GreenhouseSource } from '../company-boards/greenhouse.source.js';
import { LeverSource } from '../company-boards/lever.source.js';
import { AshbySource } from '../company-boards/ashby.source.js';
import { WorkableSource } from '../company-boards/workable.source.js';
import { SmartRecruitersSource } from '../company-boards/smartrecruiters.source.js';
import type { NormalizedJob } from '../job-source.interface.js';
import { RefreshService } from './refresh.service.js';

const job = (externalId: string): NormalizedJob => ({
  source: 'himalayas',
  externalId,
  kind: 'POST',
  title: 'Backend Developer',
  company: 'Example',
  location: null,
  locationRestrictions: ['India'],
  timezoneRestrictions: [],
  isRemote: true,
  description: 'Description',
  applyUrl: 'https://example.com/apply',
  sourceUrl: 'https://example.com/job',
  visaFilterMatched: false,
  salaryMin: null,
  salaryMax: null,
  currency: null,
  salaryPeriod: null,
  languageCode: 'eng',
  isEnglish: true,
  postedAt: new Date('2026-12-20T00:00:00Z'),
  expiresAt: null,
});

const emptyBoard = (name: string) => ({ name, fetchJobs: vi.fn(async () => []) });

describe('RefreshService', () => {
  it('counts new and updated jobs and isolates source failures', async () => {
    const repository = {
      wantedRoleFamilies: vi.fn(async () => ['node-backend']),
      findBySourceExternalId: vi.fn(async (_source: string, externalId: string) =>
        externalId === 'existing' ? { id: '1' } : null,
      ),
      upsert: vi.fn(async () => ({ id: '1' })),
    };
    const himalayas = {
      name: 'himalayas',
      fetchJobs: vi.fn(async () => [job('new'), job('existing')]),
    };
    const arbeitnow = {
      name: 'arbeitnow',
      fetchJobs: vi.fn(async () => {
        throw new Error('API unavailable');
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RefreshService,
        { provide: JobsRepository, useValue: repository },
        { provide: HimalayasSource, useValue: himalayas },
        { provide: ArbeitnowSource, useValue: arbeitnow },
        { provide: GreenhouseSource, useValue: emptyBoard('greenhouse') },
        { provide: LeverSource, useValue: emptyBoard('lever') },
        { provide: AshbySource, useValue: emptyBoard('ashby') },
        { provide: WorkableSource, useValue: emptyBoard('workable') },
        { provide: SmartRecruitersSource, useValue: emptyBoard('smartrecruiters') },
      ],
    }).compile();

    const result = await module.get(RefreshService).refresh();

    expect(result.sources.himalayas).toEqual({ new: 1, updated: 1, failed: 0 });
    expect(result.sources.arbeitnow).toEqual({ new: 0, updated: 0, failed: 1, errors: ['API unavailable'] });
    expect(repository.upsert).toHaveBeenCalledTimes(2);
  });

  it('counts an individual upsert failure without stopping the source', async () => {
    const repository = {
      wantedRoleFamilies: vi.fn(async () => ['node-backend']),
      findBySourceExternalId: vi.fn(async () => null),
      upsert: vi
        .fn()
        .mockRejectedValueOnce(new Error('database down'))
        .mockResolvedValueOnce({ id: '2' }),
    };
    const himalayas = {
      name: 'himalayas',
      fetchJobs: vi.fn(async () => [job('bad'), job('good')]),
    };
    const arbeitnow = {
      name: 'arbeitnow',
      fetchJobs: vi.fn(async () => []),
    };

    const module = await Test.createTestingModule({
      providers: [
        RefreshService,
        { provide: JobsRepository, useValue: repository },
        { provide: HimalayasSource, useValue: himalayas },
        { provide: ArbeitnowSource, useValue: arbeitnow },
        { provide: GreenhouseSource, useValue: emptyBoard('greenhouse') },
        { provide: LeverSource, useValue: emptyBoard('lever') },
        { provide: AshbySource, useValue: emptyBoard('ashby') },
        { provide: WorkableSource, useValue: emptyBoard('workable') },
        { provide: SmartRecruitersSource, useValue: emptyBoard('smartrecruiters') },
      ],
    }).compile();

    const result = await module.get(RefreshService).refresh();

    expect(result.sources.himalayas).toEqual({ new: 1, updated: 0, failed: 1 });
  });

  it('drops non-target roles before saving, counts them, and marks duplicates after saving', async () => {
    const repository = { wantedRoleFamilies: vi.fn(async () => ['node-backend']), findBySourceExternalId: vi.fn(async () => null), upsert: vi.fn(async () => ({ id: '1' })) };
    const designer = { ...job('designer'), source: 'arbeitnow', title: 'Senior Product Designer' };
    const backend = { ...job('backend'), source: 'arbeitnow', title: 'Senior Backend Engineer' };
    const arbeitnow = { name: 'arbeitnow', fetchJobs: vi.fn(async () => [designer, backend]) };
    const duplicates = { markDuplicates: vi.fn(async () => ({ groups: 1, marked: 1 })) };
    const service = new RefreshService(repository as never, emptyBoard('himalayas') as never, arbeitnow as never, emptyBoard('greenhouse') as never, emptyBoard('lever') as never, emptyBoard('ashby') as never, emptyBoard('workable') as never, emptyBoard('smartrecruiters') as never, duplicates as never);

    const result = await service.refresh();

    expect(result.sources.arbeitnow).toEqual({ new: 1, updated: 0, failed: 0, skippedRole: 1 });
    expect(repository.upsert).toHaveBeenCalledTimes(1);
    expect(repository.upsert).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'backend' }));
    expect(result.duplicates).toEqual({ groups: 1, marked: 1 });
  });

  it("keeps the role families someone picked (D-041) and tells the sources which ones", async () => {
    const repository = { wantedRoleFamilies: vi.fn(async () => ['node-backend', 'frontend']), findBySourceExternalId: vi.fn(async () => null), upsert: vi.fn(async () => ({ id: '1' })) };
    const jobs = [
      { ...job('front'), source: 'arbeitnow', title: 'Senior Frontend Engineer' },
      { ...job('mobile'), source: 'arbeitnow', title: 'iOS Engineer' },
      { ...job('designer'), source: 'arbeitnow', title: 'Senior Product Designer' },
    ];
    const arbeitnow = { name: 'arbeitnow', fetchJobs: vi.fn(async () => jobs) };
    const service = new RefreshService(repository as never, emptyBoard('himalayas') as never, arbeitnow as never, emptyBoard('greenhouse') as never, emptyBoard('lever') as never, emptyBoard('ashby') as never, emptyBoard('workable') as never, emptyBoard('smartrecruiters') as never);
    const result = await service.refresh();
    expect(arbeitnow.fetchJobs).toHaveBeenCalledWith(expect.any(Date), { roles: ['node-backend', 'frontend'] });
    expect(result.sources.arbeitnow).toEqual({ new: 1, updated: 0, failed: 0, skippedRole: 2 });
    expect(repository.upsert).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'front' }));
  });

  it('reports a funnel per source and drops non-India jobs only for sources that ask for it', async () => {
    const repository = { wantedRoleFamilies: vi.fn(async () => ['node-backend']), findBySourceExternalId: vi.fn(async () => null), upsert: vi.fn(async () => ({ id: '1' })) };
    const remote = (externalId: string, title: string, location: string | null, tags: string[] = []) => ({ ...job(externalId), source: 'remoteok', title, location, locationRestrictions: [], tags });
    const feed = {
      name: 'remoteok',
      filterLocation: true,
      lastStats: { fetched: 10, tooOld: 5, skippedRole: 0, skippedLocation: 0, saved: 0 },
      fetchJobs: vi.fn(async () => [
        remote('asia', 'Senior Software Engineer', 'Asia', ['nodejs']), // kept through the tag
        remote('us', 'Backend Engineer', 'US Only'),                    // location
        remote('anywhere', 'Node.js Developer', ''),                    // remote, no country
        remote('cook', 'Line Cook', 'Asia'),                            // role
        remote('plain', 'Software Engineer', 'Asia'),                   // role: no Node in post or tags
      ]),
    };
    // Arbeitnow does not ask for the location filter: a Berlin job is still saved.
    const arbeitnow = { name: 'arbeitnow', fetchJobs: vi.fn(async () => [{ ...job('berlin'), source: 'arbeitnow', location: 'Berlin', locationRestrictions: [] }]) };
    const service = new RefreshService(repository as never, emptyBoard('himalayas') as never, arbeitnow as never, emptyBoard('greenhouse') as never, emptyBoard('lever') as never, emptyBoard('ashby') as never, emptyBoard('workable') as never, emptyBoard('smartrecruiters') as never, undefined, [feed as never]);

    const result = await service.refresh();

    expect(result.funnel?.remoteok).toEqual({ fetched: 10, tooOld: 5, skippedRole: 2, skippedLocation: 1, saved: 2 });
    expect(result.funnel?.arbeitnow).toEqual({ fetched: 1, tooOld: 0, skippedRole: 0, skippedLocation: 0, saved: 1 });
    const saved = (repository.upsert.mock.calls as unknown as Array<[{ externalId: string }]>).map(([input]) => input.externalId);
    expect(saved.sort()).toEqual(['anywhere', 'asia', 'berlin']);
  });

  it('sums company-board funnels from the per-company reports', async () => {
    const repository = { wantedRoleFamilies: vi.fn(async () => ['node-backend']), findBySourceExternalId: vi.fn(async () => null), upsert: vi.fn(async () => ({ id: '1' })) };
    const lever = {
      name: 'lever',
      lastReport: [
        { company: 'HighLevel', system: 'lever', board: 'gohighlevel', fetched: 79, tooOld: 71, skippedRole: 6, skippedLocation: 2, kept: 0 },
        { company: 'CRED', system: 'lever', board: 'cred', fetched: 15, tooOld: 14, skippedRole: 1, skippedLocation: 0, kept: 0 },
      ],
      fetchJobs: vi.fn(async () => []),
    };
    const service = new RefreshService(repository as never, emptyBoard('himalayas') as never, emptyBoard('arbeitnow') as never, emptyBoard('greenhouse') as never, lever as never, emptyBoard('ashby') as never, emptyBoard('workable') as never, emptyBoard('smartrecruiters') as never);
    const result = await service.refresh();
    expect(result.funnel?.lever).toEqual({ fetched: 94, tooOld: 85, skippedRole: 7, skippedLocation: 2, saved: 0 });
    expect(result.companies).toHaveLength(2);
  });
});
