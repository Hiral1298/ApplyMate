import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { ManualJobsController } from '../src/manual-jobs/manual-jobs.controller.js';
import { ManualJobsService, manualExternalId } from '../src/manual-jobs/manual-jobs.service.js';
import { ManualJobExtractor } from '../src/manual-jobs/manual-job-extractor.js';
import { OllamaLlmService } from '../src/ai/ollama.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { JobsService } from '../src/jobs/jobs.service.js';
import { JobsRepository } from '../src/jobs/jobs.repository.js';
import { EligibilityTrustService } from '../src/jobs/eligibility-trust.service.js';
import { MatchService } from '../src/ai/match.service.js';
import { AiQueue } from '../src/ai/ai.queue.js';
import { ProfileService } from '../src/profile/profile.service.js';
import { actAsUsers, TEST_USER_HEADER } from './helpers/test-user.js';

const text = readFileSync('test/fixtures/manual/naukri-paste.txt', 'utf8');
const valid = {
  text, link: 'https://www.naukri.com/job-listings-senior-node-js-developer-123',
  title: 'Senior Node.js Developer', company: 'Acme Fintech Pvt Ltd', location: 'Ahmedabad, Gujarat, India (Hybrid)',
  skills: ['Node.js', 'NestJS'], salaryMin: 2500000, salaryMax: 3500000, currency: 'INR', salaryPeriod: 'year',
  recruiterEmail: 'priya.recruiter@acmefintech.example',
};

describe('Manual jobs (HTTP)', () => {
  let app: INestApplication;
  const rows = new Map<string, Record<string, unknown>>();
  const prisma = {
    job: {
      upsert: vi.fn(async ({ where, create, update }: { where: { source_externalId: { source: string; externalId: string } }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
        const key = `${where.source_externalId.source}:${where.source_externalId.externalId}`;
        const existing = rows.get(key);
        const row = existing ? Object.assign(existing, update) : { id: `job-${rows.size + 1}`, ...create };
        rows.set(key, row);
        return row;
      }),
      // findVisible: { id, OR: [{ ownerUserId: null }, { ownerUserId: <user> }] }
      findFirst: vi.fn(async ({ where }: { where: { id: string; OR: Array<{ ownerUserId: string | null }> } }) =>
        [...rows.values()].find((row) => row.id === where.id && where.OR.some((rule) => (row.ownerUserId ?? null) === rule.ownerUserId)) ?? null),
    },
    matchResult: { findMany: vi.fn(async () => []) },
  };
  const matches = { prepareJobEmbedding: vi.fn(async () => true), scoreJob: vi.fn(async () => ({ status: 'ok', score: 90 })) };
  const llm = { generateJson: vi.fn(async () => ({ status: 'ok', value: { title: 'Senior Node.js Developer', company: 'Acme Fintech Pvt Ltd', location: 'Ahmedabad', skills: ['NestJS'], salary: null, recruiterEmail: null }, durationMs: 1 })) };
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  const queue = new AiQueue();
  queue.pauseMs = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ManualJobsController],
      providers: [
        ManualJobsService, ManualJobExtractor, JobsService, JobsRepository, EligibilityTrustService,
        { provide: PrismaService, useValue: prisma },
        { provide: OllamaLlmService, useValue: llm },
        { provide: MatchService, useValue: matches },
        { provide: AiQueue, useValue: queue },
        // Pasted jobs show whatever the profile says (D-041); this one has no matching role.
        { provide: ProfileService, useValue: { get: async () => ({ roles: ['frontend'], seniority: 'junior', workModes: ['visa'], country: 'IN', onboarded: true }) } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    actAsUsers(app);
    await app.init();
  });
  afterAll(async () => { queue.onModuleDestroy(); await app.close(); });

  it('extract: returns an editable preview and keeps the link without fetching it', async () => {
    const response = await request(app.getHttpServer()).post('/manual-jobs/extract').send({ text, link: valid.link }).expect(201);
    expect(response.body).toMatchObject({ title: 'Senior Node.js Developer', skills: ['NestJS'], recruiterEmail: 'priya.recruiter@acmefintech.example', link: valid.link, extractedBy: 'ai' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['too-short text', { text: 'Node dev' }, /at least 40 characters/],
    ['a non-http link', { text, link: 'file:///etc/passwd' }, /link/],
  ])('extract: rejects %s', async (_name, body, message) => {
    const response = await request(app.getHttpServer()).post('/manual-jobs/extract').send(body).expect(400);
    expect(response.body.message.join(' ')).toMatch(message);
  });

  it('save: stores kind POST, source manual, labels it and queues the match', async () => {
    const response = await request(app.getHttpServer()).post('/manual-jobs').send(valid).expect(201);
    expect(response.body.job).toMatchObject({ source: 'manual', kind: 'POST', title: 'Senior Node.js Developer', applyUrl: valid.link, sourceUrl: valid.link, recruiterEmail: valid.recruiterEmail, skills: ['Node.js', 'NestJS'], eligibilityLabel: 'India OK', trustLabel: 'Check carefully' });
    expect(response.body.job.externalId).toBe(manualExternalId(text, valid.link));
    expect(response.body.job.description).toContain('<p>Senior Node.js Developer<br>');
    expect(response.body.matchQueued).toBe(true);
    expect(response.body.job.ownerUserId).toBe('local');
    await vi.waitFor(() => expect(matches.scoreJob).toHaveBeenCalledWith(response.body.job.id, 'local'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('save: the same paste twice updates one job', async () => {
    await request(app.getHttpServer()).post('/manual-jobs').send({ ...valid, title: 'Senior Node.js Developer (edited)' }).expect(201);
    expect(rows.size).toBe(1);
    expect([...rows.values()][0].title).toBe('Senior Node.js Developer (edited)');
  });

  it('save: escapes pasted HTML so it cannot run on the page', async () => {
    const response = await request(app.getHttpServer()).post('/manual-jobs').send({ ...valid, text: `${text}\n<script>alert(1)</script>` }).expect(201);
    expect(response.body.job.description).toContain('&lt;script&gt;');
    expect(response.body.job.description).not.toContain('<script>');
  });

  it("keeps a pasted job private: the same paste by another user is their own job", async () => {
    const before = new Map([...rows].map(([key, row]) => [key, { ...row }]));
    const response = await request(app.getHttpServer()).post('/manual-jobs').set(TEST_USER_HEADER, 'user-b').send(valid).expect(201);
    expect(response.body.job).toMatchObject({ ownerUserId: 'user-b', externalId: manualExternalId(text, valid.link, 'user-b') });
    expect(response.body.job.externalId).not.toBe(manualExternalId(text, valid.link));
    expect(rows.size).toBe(before.size + 1);
    for (const [key, row] of before) expect(rows.get(key)).toEqual(row); // mine untouched
    await vi.waitFor(() => expect(matches.scoreJob).toHaveBeenCalledWith(response.body.job.id, 'user-b'));
    // Neither user can open the other's pasted job.
    const service = app.get(JobsService);
    await expect(service.findOne('user-c', response.body.job.id)).rejects.toThrow('Job not found');
    await expect(service.findOne('user-b', [...before.values()][0].id as string)).rejects.toThrow('Job not found');
    await expect(service.findOne('local', [...before.values()][0].id as string)).resolves.toMatchObject({ ownerUserId: 'local' });
  });

  it.each([
    ['missing title', { ...valid, title: '' }, /title: Title is required/],
    ['bad email', { ...valid, recruiterEmail: 'not-an-email' }, /Recruiter email is not valid/],
    ['min above max', { ...valid, salaryMin: 5, salaryMax: 1 }, /Salary min must not be above max/],
    ['javascript: link', { ...valid, link: 'javascript:alert(1)' }, /link/],
  ])('save: rejects %s with 400', async (_name, body, message) => {
    const response = await request(app.getHttpServer()).post('/manual-jobs').send(body).expect(400);
    expect(response.body.message.join(' ')).toMatch(message);
  });
});
