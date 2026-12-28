import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MulterModule, type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OllamaLlmService } from '../src/ai/ollama.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { VideoQaController } from '../src/video-qa/video-qa.controller.js';
import { videoUploadOptions } from '../src/video-qa/video-qa.module.js';
import { VideoQaService } from '../src/video-qa/video-qa.service.js';
import { actAsUsers, TEST_USER_HEADER } from './helpers/test-user.js';

// Video Q&A read in the browser (Part 6, D-044): the page sends frames one at
// a time, then asks for one answer at a time. In-memory table, fake AI.
type Row = Record<string, unknown>;
const matches = (row: Row, where: Record<string, unknown>) => Object.entries(where).every(([key, value]) => {
  if (value && typeof value === 'object' && 'in' in value) return (value as { in: unknown[] }).in.includes(row[key]);
  if (value && typeof value === 'object' && 'lt' in value) return (row[key] as Date) < (value as { lt: Date }).lt;
  return row[key] === value;
});
const apply = (row: Row, data: Row) => {
  for (const [key, value] of Object.entries(data)) row[key] = value && typeof value === 'object' && 'increment' in value ? Number(row[key]) + (value as { increment: number }).increment : value;
  row.updatedAt = new Date();
  return row;
};

function memoryPrisma() {
  const rows = new Map<string, Row>();
  let next = 1;
  return {
    rows,
    videoQa: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { id: `v${next++}`, status: 'queued', progressDone: 0, progressTotal: 0, frameCount: 0, error: null, questions: [], createdAt: new Date(), updatedAt: new Date(), ...data };
        rows.set(row.id as string, row);
        return { ...row };
      }),
      findFirst: vi.fn(async ({ where }: { where: Row }) => { const row = [...rows.values()].find((item) => matches(item, where)); return row ? { ...row } : null; }),
      findMany: vi.fn(async ({ where }: { where?: Row } = {}) => [...rows.values()].filter((row) => !where || matches(row, where)).map((row) => ({ ...row }))),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Row }) => ({ ...apply(rows.get(where.id)!, data) })),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => { let count = 0; for (const row of rows.values()) if (matches(row, where)) { apply(row, data); count += 1; } return { count }; }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { rows.delete(where.id); }),
    },
  };
}

const FRAME = 'A'.repeat(400_000); // a 300 KB JPEG as base64: over the old 100 KB JSON limit

describe('Video Q&A read in the browser (HTTP)', () => {
  let app: NestExpressApplication;
  let dir: string;
  let prisma: ReturnType<typeof memoryPrisma>;
  let llm: { generateJson: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'applymate-recordings-'));
    prisma = memoryPrisma();
    llm = {
      generateJson: vi.fn(async (_prompt: string, _schema: unknown, options: { images?: string[] } = {}) => (options.images
        ? { status: 'ok', value: { questions: [{ question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http'] }] }, durationMs: 1 }
        : { status: 'ok', value: { answer: 'http', optionNumber: 2, explanation: 'Built in.' }, durationMs: 1 })),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ VIDEO_STORAGE_DIR: dir })] }),
        MulterModule.registerAsync({ imports: [ConfigModule], inject: [ConfigService], useFactory: videoUploadOptions }),
      ],
      controllers: [VideoQaController],
      providers: [VideoQaService, { provide: PrismaService, useValue: prisma }, { provide: OllamaLlmService, useValue: llm }],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.useBodyParser('json', { limit: '4mb' }); // as in src/app.factory.ts
    actAsUsers(app);
    await app.init();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('reads frames one per request, merges the questions, answers one per request, and keeps no file', async () => {
    const server = app.getHttpServer();
    const run = (await request(server).post('/video-qa/browser').send({ fileName: 'quiz.webm', sizeBytes: 5_000_000, durationSec: 9, frameCount: 2 }).expect(201)).body;
    expect(run).toMatchObject({ status: 'reading', progressTotal: 2, frameCount: 2 });
    expect(run).not.toHaveProperty('storedPath');

    const found = [];
    for (const seconds of [1, 4]) {
      const answer = (await request(server).post(`/video-qa/${run.id}/frame`).send({ seconds, image: FRAME }).expect(201)).body;
      expect(answer.unreadable).toBe(false);
      found.push(...answer.questions);
    }
    expect(found).toEqual([
      { question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http'], seconds: 1 },
      { question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http'], seconds: 4 },
    ]);
    expect((await request(server).get(`/video-qa/${run.id}`).expect(200)).body.progressDone).toBe(2);

    const answering = (await request(server).post(`/video-qa/${run.id}/frames-done`).send({ found, unreadable: 0 }).expect(201)).body;
    expect(answering).toMatchObject({ status: 'answering', progressTotal: 1, progressDone: 0 });
    const done = (await request(server).post(`/video-qa/${run.id}/answer-step`).expect(201)).body;
    expect(done).toMatchObject({ status: 'done', progressDone: 1, error: null });
    expect(done.questions).toEqual([expect.objectContaining({ question: 'Which Node.js module creates an HTTP server?', answer: 'http', answerSource: 'ai', firstSeenSec: 1, frames: 2 })]);
    // A finished run cannot be stepped again, and cannot be retried (there is no file).
    await request(server).post(`/video-qa/${run.id}/answer-step`).expect(409);
    expect((await request(server).post(`/video-qa/${run.id}/retry`).expect(400)).body.message).toMatch(/Choose the file again/);
    expect(await readdir(dir)).toEqual([]);
    // The images went to the vision model; each call counts for this user.
    expect(llm.generateJson.mock.calls.filter((call) => (call[2] as { images?: string[] }).images?.[0] === FRAME)).toHaveLength(2);
    expect(llm.generateJson.mock.calls.every((call) => (call[2] as { userId?: string }).userId === 'local')).toBe(true);
  });

  it('stops the run on a fatal AI error, such as the daily limit, and says why', async () => {
    const server = app.getHttpServer();
    const run = (await request(server).post('/video-qa/browser').send({ fileName: 'quiz.mp4', sizeBytes: 1, durationSec: 3, frameCount: 1 }).expect(201)).body;
    llm.generateJson.mockResolvedValueOnce({ status: 'unclear', value: null, durationMs: 0, errorCode: 'daily_limit', error: "You have used today's 40 AI requests. More after midnight, India time." });
    const refused = await request(server).post(`/video-qa/${run.id}/frame`).send({ seconds: 0, image: FRAME }).expect(409);
    expect(refused.body.message).toMatch(/today's 40 AI requests/);
    expect((await request(server).get(`/video-qa/${run.id}`).expect(200)).body).toMatchObject({ status: 'failed', error: expect.stringMatching(/today's 40/) });
  });

  it('checks what the page sends, and keeps runs private', async () => {
    const server = app.getHttpServer();
    await request(server).post('/video-qa/browser').send({ fileName: 'x.mp4', sizeBytes: 1, durationSec: 3, frameCount: 0 }).expect(400);
    await request(server).post('/video-qa/browser').send({ fileName: 'x.mp4', sizeBytes: 1, durationSec: 3, frameCount: 121 }).expect(400);
    const run = (await request(server).post('/video-qa/browser').send({ fileName: 'x.mp4', sizeBytes: 1, durationSec: 3, frameCount: 1 }).expect(201)).body;
    await request(server).post(`/video-qa/${run.id}/frame`).send({ seconds: 0, image: 'not base64!' }).expect(400);
    await request(server).post(`/video-qa/${run.id}/frame`).set(TEST_USER_HEADER, 'user-b').send({ seconds: 0, image: FRAME }).expect(404);
    await request(server).post(`/video-qa/${run.id}/answer-step`).expect(409); // still reading
  });

  it('serverless: the file upload is refused, and a run whose page was closed is stopped after 15 minutes', async () => {
    vi.stubEnv('RUN_MODE', 'serverless');
    const server = app.getHttpServer();
    const refused = await request(server).post('/video-qa').attach('file', Buffer.from('video'), { filename: 'quiz.mp4', contentType: 'video/mp4' }).expect(400);
    expect(refused.body.message).toMatch(/read in your browser/);
    const run = (await request(server).post('/video-qa/browser').send({ fileName: 'x.mp4', sizeBytes: 1, durationSec: 3, frameCount: 1 }).expect(201)).body;
    prisma.rows.get(run.id)!.updatedAt = new Date(Date.now() - 16 * 60 * 1000);
    expect((await request(server).get('/video-qa').expect(200)).body[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/page was closed/) });
  });
});
