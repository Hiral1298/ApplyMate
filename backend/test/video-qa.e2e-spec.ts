import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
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

// In-memory table, a temporary recordings folder and a fake local AI:
// the real database, storage and Ollama are never touched.
function memoryPrisma() {
  const rows = new Map<string, Record<string, unknown>>();
  let next = 1;
  return {
    rows,
    videoQa: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `v${next++}`, status: 'queued', progressDone: 0, progressTotal: 0, frameCount: 0, error: null, questions: [], createdAt: new Date(), updatedAt: new Date(), ...data };
        rows.set(row.id, row);
        return { ...row };
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (rows.has(where.id) ? { ...rows.get(where.id)! } : null)),
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
        const row = rows.get(where.id);
        return row && row.userId === where.userId ? { ...row } : null;
      }),
      findMany: vi.fn(async ({ where }: { where?: { status?: { in: string[] }; userId?: string } } = {}) => [...rows.values()]
        .filter((row) => (!where?.status || where.status.in.includes(row.status as string)) && (!where?.userId || row.userId === where.userId))
        .map((row) => ({ ...row }))),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({ ...Object.assign(rows.get(where.id)!, data) })),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { rows.delete(where.id); }),
    },
  };
}

const llm = {
  generateJson: vi.fn(async (_prompt: string, _schema: unknown, options: { images?: string[] } = {}) => (options.images
    ? { status: 'ok', value: { questions: [{ question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http'] }] }, durationMs: 1 }
    : { status: 'ok', value: { answer: 'http', optionNumber: 2, explanation: 'Built in.' }, durationMs: 1 })),
};

describe('Video Q&A (HTTP)', () => {
  let app: INestApplication;
  let dir: string;
  let service: VideoQaService;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'applymate-recordings-'));
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ VIDEO_STORAGE_DIR: dir })] }),
        MulterModule.registerAsync({ imports: [ConfigModule], inject: [ConfigService], useFactory: videoUploadOptions }),
      ],
      controllers: [VideoQaController],
      providers: [VideoQaService, { provide: PrismaService, useValue: memoryPrisma() }, { provide: OllamaLlmService, useValue: llm }],
    }).compile();
    app = moduleRef.createNestApplication();
    actAsUsers(app);
    await app.init();
    service = app.get(VideoQaService);
  });

  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('uploads a recording, stores it under the recordings folder and returns the questions with answers', async () => {
    const created = await request(app.getHttpServer())
      .post('/video-qa')
      .attach('file', 'test/fixtures/video-qa/quiz-3-questions.mp4', { contentType: 'video/mp4' })
      .expect(201);
    expect(created.body).toMatchObject({ fileName: 'quiz-3-questions.mp4', status: 'queued', sizeBytes: 35721 });
    expect(created.body.durationSec).toBeCloseTo(9.07, 1);
    expect(created.body).not.toHaveProperty('storedPath');
    expect((await readdir(dir)).filter((name) => name.endsWith('.mp4'))).toHaveLength(1);

    await service.idle();
    const result = await request(app.getHttpServer()).get(`/video-qa/${created.body.id}`).expect(200);
    expect(result.body).toMatchObject({ status: 'done', frameCount: 3 });
    expect(result.body.questions).toEqual([expect.objectContaining({ question: 'Which Node.js module creates an HTTP server?', answer: 'http', answerSource: 'ai', frames: 3 })]);

    const list = await request(app.getHttpServer()).get('/video-qa').expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('refuses files that are not videos, and keeps nothing', async () => {
    const wrongType = await request(app.getHttpServer())
      .post('/video-qa')
      .attach('file', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' })
      .expect(400);
    expect(wrongType.body.message).toBe('Upload a screen recording: MP4, MOV, WebM or MKV.');

    const fakeVideo = await request(app.getHttpServer())
      .post('/video-qa')
      .attach('file', 'test/fixtures/video-qa/not-a-video.mp4', { contentType: 'video/mp4' })
      .expect(400);
    expect(fakeVideo.body.message).toMatch(/not a video ApplyMate can read/);
    expect(await readdir(dir)).toEqual([]);

    const missing = await request(app.getHttpServer()).post('/video-qa').expect(400);
    expect(missing.body.message).toBe('A screen recording file is required');
  });

  it('returns 404 for an unknown recording, and deletes a finished one with its file', async () => {
    await request(app.getHttpServer()).get('/video-qa/nope').expect(404);
    const created = await request(app.getHttpServer())
      .post('/video-qa')
      .attach('file', 'test/fixtures/video-qa/quiz-3-questions.mp4', { contentType: 'video/mp4' })
      .expect(201);
    await service.idle();
    await request(app.getHttpServer()).delete(`/video-qa/${created.body.id}`).expect(200, { deleted: true });
    expect(await readdir(dir)).toEqual([]);
    await request(app.getHttpServer()).get(`/video-qa/${created.body.id}`).expect(404);
  });

  it("keeps recordings private: another user gets 404 and cannot delete them", async () => {
    const server = app.getHttpServer();
    const created = await request(server).post('/video-qa').attach('file', 'test/fixtures/video-qa/quiz-3-questions.mp4', { contentType: 'video/mp4' }).expect(201);
    await service.idle();
    expect((await request(server).get('/video-qa').set(TEST_USER_HEADER, 'user-b').expect(200)).body).toEqual([]);
    await request(server).get(`/video-qa/${created.body.id}`).set(TEST_USER_HEADER, 'user-b').expect(404);
    await request(server).post(`/video-qa/${created.body.id}/retry`).set(TEST_USER_HEADER, 'user-b').expect(404);
    await request(server).delete(`/video-qa/${created.body.id}`).set(TEST_USER_HEADER, 'user-b').expect(404);
    expect(await readdir(dir)).toHaveLength(1);
    expect((await request(server).get(`/video-qa/${created.body.id}`).expect(200)).body).toMatchObject({ status: 'done' });
    expect((await request(server).get('/video-qa').expect(200)).body).toHaveLength(1);
  });
});
