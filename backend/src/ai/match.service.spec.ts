import { ConfigService } from '@nestjs/config';
import { EligibilityTrustService } from '../jobs/eligibility-trust.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AiQueue } from './ai.queue.js';
import type { OllamaLlmService } from './ollama.service.js';
import { MatchService } from './match.service.js';

const job = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: `Backend ${id}`, company: 'Acme', description: '<p>NestJS &amp; TypeScript</p>', source: 'himalayas',
  location: null, locationRestrictions: [], visaFilterMatched: false, updatedAt: new Date('2026-12-24T00:00:00Z'), ...extra,
});

function setup(llmResult: unknown, jobs = [job('j1')], profile: Record<string, unknown> = { roles: ['node-backend', 'data'], seniority: 'senior', workModes: ['india', 'visa', 'uae'], onboarded: true }) {
  const resume: Record<string, unknown> = { id: 'r1', text: 'Node.js NestJS PostgreSQL', active: true };
  const results = new Map<string, Record<string, unknown>>();
  const prisma = {
    job: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => jobs.find((item) => item.id === where.id) ?? null),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => jobs.find((item) => item.id === where.id) ?? null),
      findMany: vi.fn(async () => jobs),
      update: vi.fn(async () => ({})),
    },
    resume: { findFirst: vi.fn(async () => resume) },
    matchResult: {
      findUnique: vi.fn(async ({ where }: { where: { resumeId_jobId: { jobId: string } } }) => results.get(where.resumeId_jobId.jobId) ?? null),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => { const row = { id: `m-${String(create.jobId)}`, ...create }; results.set(String(create.jobId), row); return row; }),
    },
    $executeRawUnsafe: vi.fn(async (sql: string, _vector: string, hash: string, id: string) => {
      if (sql.includes('"jobs"')) { const target = jobs.find((item) => item.id === id) as Record<string, unknown> | undefined; if (target) target.embeddingTextHash = hash; }
      else (resume as Record<string, unknown>).textHash = hash;
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async (_sql?: string, ..._params: unknown[]) => [] as Array<Record<string, unknown>>),
  };
  const llm = { generateJson: vi.fn(async () => llmResult) };
  const profiles = { get: vi.fn(async () => profile) };
  const service = new MatchService(prisma as unknown as PrismaService, new ConfigService({}), llm as unknown as OllamaLlmService, new EligibilityTrustService(), profiles as never);
  const embed = vi.spyOn(service, 'embedText').mockResolvedValue(null);
  return { service, prisma, llm, resume, embed };
}

const ok = { status: 'ok', value: { score: 84, matchedSkills: ['NestJS'], missingSkills: ['Kafka'], reason: 'Strong NestJS fit.' }, durationMs: 1200 };

describe('MatchService.scoreJob', () => {
  it('stores a validated result and reuses it while resume and job text are unchanged', async () => {
    const { service, prisma, llm } = setup(ok);
    const first = await service.scoreJob('j1', 'local');
    expect(first).toMatchObject({ score: 84, status: 'ok', durationMs: 1200 });
    // The score belongs to this user's resume; the shared job row is never written.
    expect(prisma.resume.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'local', active: true } }));
    expect(prisma.matchResult.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ resumeId: 'r1', jobId: 'j1', score: 84, status: 'ok' }) }));
    expect(prisma.job.update).not.toHaveBeenCalled();
    await service.scoreJob('j1', 'local');
    expect(llm.generateJson).toHaveBeenCalledTimes(1);
  });

  it('sends plain text marked as untrusted, never raw HTML', async () => {
    const { service, llm } = setup(ok);
    await service.scoreJob('j1', 'local');
    const prompt = (llm.generateJson.mock.calls[0] as unknown as [string])[0];
    expect(prompt).toContain('Description: NestJS & TypeScript');
    expect(prompt).toContain('untrusted');
    expect(prompt).not.toContain('<p>');
  });

  it('Ollama down: returns the reason and writes nothing', async () => {
    const { service, prisma } = setup({ status: 'unclear', value: null, durationMs: 3, errorCode: 'ollama_down', error: 'Ollama is not running at http://127.0.0.1:11434. Start it with "ollama serve".' });
    await expect(service.scoreJob('j1', 'local')).resolves.toMatchObject({ status: 'unclear', errorCode: 'ollama_down', reason: expect.stringContaining('ollama serve') });
    expect(prisma.matchResult.upsert).not.toHaveBeenCalled();
    expect(prisma.job.update).not.toHaveBeenCalled();
  });

  it('missing model: returns the pull command', async () => {
    const { service } = setup({ status: 'unclear', value: null, durationMs: 3, errorCode: 'model_missing', error: "Ollama model 'qwen3:8b' is not installed. Run \"ollama pull qwen3:8b\"." });
    await expect(service.scoreJob('j1', 'local')).resolves.toMatchObject({ errorCode: 'model_missing', reason: expect.stringContaining('ollama pull qwen3:8b') });
  });
});

describe('MatchService.scoreTop20', () => {
  it('skips not-eligible jobs, never double-queues, and a failing job is counted without an unhandled rejection', async () => {
    const jobs = [job('j1'), job('j2', { description: 'No visa sponsorship. Residents only.' }), job('j3')];
    const { service } = setup({ status: 'unclear', value: null, durationMs: 1, errorCode: 'ollama_down', error: 'Ollama is not running' }, jobs);
    const queue = new AiQueue();
    queue.pauseMs = 0;
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      await expect(service.scoreTop20(queue, 'local')).resolves.toEqual({ queued: 2, skippedAlreadyQueued: 0, ranking: 'embedding' });
      // A second click while ranking is still waiting adds nothing.
      await expect(service.scoreTop20(queue, 'local')).resolves.toMatchObject({ queued: 0, ranking: 'already running' });
      await vi.waitFor(() => expect(queue.progress('local')).toMatchObject({ running: false, failed: 2, completed: 1 }));
      expect(service.lastRanking.get('local')?.method).toBe('title'); // embeddings mocked as unavailable
      await new Promise((r) => setTimeout(r, 10));
      expect(unhandled).not.toHaveBeenCalled();
      expect(queue.progress('local').lastError).toContain('Ollama is not running');
    } finally {
      process.off('unhandledRejection', unhandled);
      queue.onModuleDestroy();
    }
  });

  /** Runs the ranking task at once and records the score tasks it queues. */
  const recordingQueue = () => {
    const order: string[] = [];
    const queue = {
      has: () => false,
      enqueue: vi.fn(async (key: string, task: () => Promise<unknown>) => { if (key === 'rank-top20') return task(); order.push(key); }),
    };
    return { order, queue };
  };

  it('falls back to target-role titles first when embeddings are unavailable', async () => {
    // Both in the profile (Data engineering and Node.js backend); only j2 has a target title.
    const jobs = [job('j1', { title: 'Senior Data Engineer' }), job('j2', { title: 'Senior Node.js Backend Engineer' })];
    const { service } = setup(ok, jobs);
    const { order, queue } = recordingQueue();
    await service.scoreTop20(queue as never, 'local');
    await vi.waitFor(() => expect(service.lastRanking.get('local')).toBeDefined());
    expect(order).toEqual(['j2', 'j1']);
    expect(service.lastRanking.get('local')?.method).toBe('title');
  });

  it("scores only jobs in the user's profile: roles, level and places to work", async () => {
    const jobs = [
      job('fit', { title: 'Senior Backend Engineer' }),
      job('designer', { title: 'Brand Designer' }),
      job('junior', { title: 'Junior Backend Developer' }),
      job('uae', { title: 'Senior Backend Engineer', location: 'Dubai, United Arab Emirates', locationRestrictions: ['Dubai, United Arab Emirates'] }),
    ];
    const { service } = setup(ok, jobs, { roles: ['node-backend'], seniority: 'senior', workModes: ['india'], onboarded: true });
    expect((await service.scoringCandidates('local')).map((item) => item.id)).toEqual(['fit']);
    const { order, queue } = recordingQueue();
    await service.scoreTop20(queue as never, 'local');
    await vi.waitFor(() => expect(service.lastRanking.get('local')).toBeDefined());
    expect(order).toEqual(['fit']);
  });

  it('ranks by resume-job embedding similarity when embeddings work', async () => {
    const jobs = [job('newest'), job('middle'), job('best')];
    const { service, prisma, embed } = setup(ok, jobs);
    embed.mockResolvedValue(Array.from({ length: 768 }, () => 0.1));
    // 'newest' could not be embedded: it must come last, not disappear.
    prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'best', similarity: 0.91 }, { id: 'middle', similarity: 0.72 }]);
    const { order, queue } = recordingQueue();
    await service.scoreTop20(queue as never, 'local');
    await vi.waitFor(() => expect(service.lastRanking.get('local')).toBeDefined());
    expect(order).toEqual(['best', 'middle', 'newest']);
    expect(service.lastRanking.get('local')?.method).toBe('embedding');
    const [sql, resumeId, ids] = prisma.$queryRawUnsafe.mock.calls[0] as unknown as [string, string, string[]];
    expect(sql).toContain('<=>');
    expect(resumeId).toBe('r1');
    expect(ids.sort()).toEqual(['best', 'middle', 'newest']);
  });

  it('never compares a vector left from another embedding model (D-042)', async () => {
    // 'stale' still holds a vector from the old model and cannot be embedded now.
    const jobs = [job('stale', { embeddingTextHash: 'hash-from-the-old-model' }), job('fresh')];
    const { service, prisma, embed } = setup(ok, jobs);
    embed.mockImplementation(async (text: string) => (text.includes('Backend stale') ? null : Array.from({ length: 768 }, () => 0.1)));
    prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'fresh', similarity: 0.8 }]);
    const ranked = await service.rankByEmbedding('local', jobs);
    const [, , ids] = prisma.$queryRawUnsafe.mock.calls[0] as unknown as [string, string, string[]];
    expect(ids).toEqual(['fresh']);
    expect(ranked?.map((item) => [item.id, item.similarity])).toEqual([['fresh', 0.8], ['stale', 0]]);
  });

  it('serverless Score top 20: ranks now, saves a plan, and each step scores the next job (D-043)', async () => {
    const jobs = [job('a'), job('b')];
    const { service, prisma, llm } = setup(ok, jobs);
    let plan: Record<string, unknown> | null = null;
    Object.assign(prisma, {
      scorePlan: {
        upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => { plan = { ...create }; return plan; }),
        update: vi.fn(async ({ data }: { data: Record<string, { increment: number } | string> }) => {
          for (const [key, value] of Object.entries(data)) plan![key] = typeof value === 'object' ? Number(plan![key]) + value.increment : value;
          return plan;
        }),
        findUnique: vi.fn(async () => plan),
      },
    });
    // The claim statement (checked against Postgres separately): next job, or nothing.
    prisma.$queryRawUnsafe.mockImplementation(async (sql?: string) => {
      if (!sql?.includes("score_plans") || !plan) return [];
      const index = Number(plan.nextIndex);
      const ids = plan.jobIds as string[];
      if (index >= ids.length) return [];
      plan.nextIndex = index + 1;
      return [{ job_id: ids[index], title: (plan.titles as string[])[index] }];
    });

    await expect(service.planTop20('local')).resolves.toEqual({ queued: 2, skippedAlreadyQueued: 0, ranking: 'title' });
    expect(await service.planProgress('local')).toMatchObject({ running: true, queued: 2, completed: 0, current: 'Backend a' });

    llm.generateJson.mockResolvedValueOnce({ status: 'unclear', value: null, durationMs: 5, errorCode: 'daily_limit', error: "You have used today's 40 AI requests." } as never);
    const first = await service.scoreStep('local');
    expect(first).toMatchObject({ scored: 'a', running: true, failed: 1, current: 'Backend b' });
    expect(first.lastError).toMatch(/^Backend a: /);
    const second = await service.scoreStep('local');
    expect(second).toMatchObject({ scored: 'b', running: false, completed: 1, failed: 1, current: null });
    await expect(service.scoreStep('local')).resolves.toMatchObject({ scored: null, running: false });
  });

  it('re-embeds only when the resume or job text changes', async () => {
    const jobs = [job('j1')];
    const { service, resume, embed } = setup(ok, jobs);
    embed.mockResolvedValue(Array.from({ length: 768 }, () => 0.2));
    await service.prepareResumeEmbedding('local');
    await service.prepareJobEmbedding('j1');
    expect(embed).toHaveBeenCalledTimes(2);
    await service.prepareResumeEmbedding('local');
    await service.prepareJobEmbedding('j1');
    expect(embed).toHaveBeenCalledTimes(2); // unchanged: no new embedding
    jobs[0].description = '<p>NestJS, TypeScript and Kafka</p>';
    resume.text = 'Node.js NestJS PostgreSQL Kafka';
    await service.prepareJobEmbedding('j1');
    await service.prepareResumeEmbedding('local');
    expect(embed).toHaveBeenCalledTimes(4);
    expect(embed.mock.calls[0][0]).toMatch(/^search_query: /);
    expect(embed.mock.calls[1][0]).toMatch(/^search_document: /);
  });

  it('sends the scoring scale so non-engineering roles score low', async () => {
    const { service, llm } = setup(ok);
    await service.scoreJob('j1', 'local');
    const prompt = (llm.generateJson.mock.calls[0] as unknown as [string])[0];
    expect(prompt).toContain('A role outside software engineering must score below 30');
  });
});
