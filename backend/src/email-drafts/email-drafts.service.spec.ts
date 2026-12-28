import { readFileSync } from 'node:fs';
import type { OllamaLlmService } from '../ai/ollama.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { EmailDraftsService, contactEmailOf } from './email-drafts.service.js';

const resumeText = readFileSync('test/fixtures/resume/sample-resume.txt', 'utf8');
const job = { id: 'j1', title: 'Backend Engineer', company: 'Beta', description: '<p>Node.js and PostgreSQL. Apply: jobs&#64;beta.example</p>', recruiterEmail: null, skills: [] };

function setup(llmResult: unknown, overrides: { job?: unknown; resume?: unknown } = {}) {
  const prisma = {
    job: { findFirst: vi.fn(async () => ('job' in overrides ? overrides.job : job)) },
    resume: { findFirst: vi.fn(async () => ('resume' in overrides ? overrides.resume : { text: resumeText })) },
  } as unknown as PrismaService;
  const llm = { generateJson: vi.fn(async () => llmResult) } as unknown as OllamaLlmService;
  return new EmailDraftsService(prisma, llm);
}

describe('EmailDraftsService', () => {
  it('uses the email written in the post when no recruiter email was saved (entities decoded)', async () => {
    const draft = await setup({ status: 'ok', value: { resumeQuotes: [] }, durationMs: 1 }).draft('local', 'j1');
    expect(draft.to).toBe('jobs@beta.example');
    expect(draft.generatedBy).toBe('ai');
    expect(contactEmailOf({ recruiterEmail: 'a@b.example', description: 'x@y.example' })).toBe('a@b.example');
  });

  it('falls back to skill-matched resume lines when Ollama is down, and says so', async () => {
    const draft = await setup({ status: 'unclear', value: null, durationMs: 0, errorCode: 'ollama_down', error: 'Ollama is not running' }).draft('local', 'j1');
    expect(draft.generatedBy).toBe('rules');
    expect(draft.warnings[0]).toMatch(/Local AI was not available \(Ollama is not running\)/);
    // The two resume bullets that mention a skill from the post (Node.js, PostgreSQL).
    expect(draft.facts.resumeQuotes).toEqual([
      'Built payment processing services in Node.js and NestJS handling 2 million transactions a month.',
      'Reduced API response time by 40% by adding Redis caching and query tuning in PostgreSQL.',
    ]);
  });

  it('refuses a job with no email, an unknown job and a missing resume', async () => {
    await expect(setup(null, { job: { ...job, description: '<p>No contact here</p>' } }).draft('local', 'j1')).rejects.toThrow('no recruiter email');
    await expect(setup(null, { job: null }).draft('local', 'nope')).rejects.toThrow('Job not found');
    await expect(setup(null, { resume: null }).draft('local', 'j1')).rejects.toThrow('Upload your resume first');
  });
});
