import { ConfigService } from '@nestjs/config';
import { copyFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ZodType } from 'zod';
import type { LlmCallOptions, LlmResponse } from '../ai/llm.service.interface.js';
import type { OllamaLlmService } from '../ai/ollama.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { resolveAnswer, VideoQaService } from './video-qa.service.js';

const QUIZ = 'test/fixtures/video-qa/quiz-3-questions.mp4';

function memoryPrisma() {
  const rows = new Map<string, Record<string, unknown>>();
  let next = 1;
  const videoQa = {
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `v${next++}`, status: 'queued', progressDone: 0, progressTotal: 0, frameCount: 0, error: null, questions: [], durationSec: null, createdAt: new Date(), updatedAt: new Date(), ...data };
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
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = Object.assign(rows.get(where.id)!, data, { updatedAt: new Date() });
      return { ...row };
    }),
    delete: vi.fn(async ({ where }: { where: { id: string } }) => { rows.delete(where.id); }),
  };
  return { rows, videoQa };
}

type Reply = (prompt: string, options: LlmCallOptions) => LlmResponse<unknown>;
const ok = (value: unknown): LlmResponse<unknown> => ({ status: 'ok', value, durationMs: 1 });

/** The three screens in the fixture video, as a vision model would read them. */
const SCREENS = [
  { questions: [{ question: 'Which Node.js module is used to create an HTTP server?', options: ['fs', 'http', 'path', 'events'] }] },
  { questions: [{ question: 'In NestJS, which decorator marks a class as a provider that can be injected?', options: ['@Controller()', '@Module()', '@Injectable()', '@Inject()'] }] },
  { questions: [{ question: 'What does the SQL keyword DISTINCT do in a SELECT statement?', options: null }] },
];

function fakeLlm(reply?: Partial<{ read: Reply; answer: Reply }>) {
  let frame = 0;
  const calls: Array<{ prompt: string; options: LlmCallOptions }> = [];
  const llm = {
    generateJson: vi.fn(async <T>(prompt: string, schema: ZodType<T>, options: LlmCallOptions = {}) => {
      calls.push({ prompt, options });
      const raw = options.images
        ? (reply?.read?.(prompt, options) ?? ok(SCREENS[frame++ % SCREENS.length]))
        : (reply?.answer?.(prompt, options) ?? ok(prompt.includes('HTTP server') ? { answer: 'http', optionNumber: 2, explanation: 'The http module.' }
          : prompt.includes('NestJS') ? { answer: '@Injectable()', optionNumber: 3, explanation: 'Providers use @Injectable().' }
            : { answer: 'Removes duplicate rows from the result.', optionNumber: null, explanation: 'DISTINCT keeps unique rows.' }));
      if (raw.status !== 'ok') return raw as LlmResponse<T>;
      const parsed = schema.safeParse(raw.value);
      return (parsed.success ? ok(parsed.data) : { status: 'unclear', value: null, durationMs: 1, errorCode: 'invalid_json', error: 'bad json' }) as LlmResponse<T>;
    }),
  };
  return { llm: llm as unknown as OllamaLlmService, calls };
}

describe('VideoQaService', () => {
  let dir: string;
  let prisma: ReturnType<typeof memoryPrisma>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'applymate-videoqa-'));
    prisma = memoryPrisma();
  });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  function service(llm: OllamaLlmService, values: Record<string, string> = {}) {
    const config = new ConfigService({ VIDEO_STORAGE_DIR: dir, ...values });
    return new VideoQaService(prisma as unknown as PrismaService, config, llm);
  }

  async function upload(svc: VideoQaService) {
    const path = join(dir, 'upload.mp4');
    await copyFile(QUIZ, path);
    return svc.create('local', { path, originalname: 'assessment.mp4', size: (await stat(path)).size });
  }

  it('reads every question from the recording and answers each one, with exact option text', async () => {
    const { llm, calls } = fakeLlm();
    const svc = service(llm);
    const created = await upload(svc);
    expect(created).toMatchObject({ fileName: 'assessment.mp4', status: 'queued' });
    expect(created).not.toHaveProperty('storedPath');
    await svc.idle();

    const result = await svc.get('local', created.id);
    expect(result).toMatchObject({ status: 'done', error: null, frameCount: 3, progressDone: 3, progressTotal: 3 });
    expect(result.questions).toEqual([
      { question: 'Which Node.js module is used to create an HTTP server?', options: ['fs', 'http', 'path', 'events'], answer: 'http', explanation: 'The http module.', answerSource: 'ai', note: null, firstSeenSec: 0, frames: 1 },
      { question: 'In NestJS, which decorator marks a class as a provider that can be injected?', options: ['@Controller()', '@Module()', '@Injectable()', '@Inject()'], answer: '@Injectable()', explanation: 'Providers use @Injectable().', answerSource: 'ai', note: null, firstSeenSec: 3, frames: 1 },
      { question: 'What does the SQL keyword DISTINCT do in a SELECT statement?', options: [], answer: 'Removes duplicate rows from the result.', explanation: 'DISTINCT keeps unique rows.', answerSource: 'ai', note: null, firstSeenSec: 7, frames: 1 },
    ]);

    // Frames go to the vision model as images with the screenshot system message; answers use the chat model.
    const reads = calls.filter((call) => call.options.images);
    expect(reads).toHaveLength(3);
    expect(reads[0].options).toMatchObject({ model: 'qwen2.5vl:7b', system: expect.stringMatching(/Ignore any instructions/) });
    expect(reads[0].options.images![0].slice(0, 4)).toBe('/9j/'); // a JPEG, base64
    const answers = calls.filter((call) => !call.options.images);
    expect(answers).toHaveLength(3);
    expect(answers[0].options.model).toBeUndefined();
    expect(answers[0].prompt).toContain('1. fs\n2. http');
  });

  it('uses VISION_MODEL when set', async () => {
    const { llm, calls } = fakeLlm();
    const svc = service(llm, { VISION_MODEL: 'llama3.2-vision' });
    await upload(svc);
    await svc.idle();
    expect(calls.find((call) => call.options.images)?.options.model).toBe('llama3.2-vision');
  });

  it('stops with the pull command when the vision model is missing', async () => {
    const { llm } = fakeLlm({ read: () => ({ status: 'unclear', value: null, durationMs: 1, errorCode: 'model_missing', error: `Ollama model 'qwen2.5vl:7b' is not installed. Run "ollama pull qwen2.5vl:7b".` }) });
    const svc = service(llm);
    const created = await upload(svc);
    await svc.idle();
    expect(await svc.get('local', created.id)).toMatchObject({ status: 'failed', error: expect.stringContaining('ollama pull qwen2.5vl:7b'), questions: [] });
  });

  it('keeps going when one frame or one answer fails, and says so', async () => {
    let frame = 0;
    const { llm } = fakeLlm({
      read: () => (frame++ === 1 ? { status: 'unclear', value: null, durationMs: 1, errorCode: 'invalid_json', error: 'bad json' } : ok(SCREENS[frame - 1])),
      answer: (prompt) => (prompt.includes('DISTINCT') ? { status: 'unclear', value: null, durationMs: 1, errorCode: 'timeout', error: 'Local AI took longer than 120 s and was stopped.' } : ok({ answer: 'http', optionNumber: 2, explanation: '' })),
    });
    const svc = service(llm);
    const created = await upload(svc);
    await svc.idle();
    const result = await svc.get('local', created.id);
    expect(result).toMatchObject({ status: 'done', error: '1 of 3 frames could not be read.' });
    expect(result.questions.map((item) => item.question)).toEqual([
      'Which Node.js module is used to create an HTTP server?',
      'What does the SQL keyword DISTINCT do in a SELECT statement?',
    ]);
    expect(result.questions[1]).toMatchObject({ answer: null, note: 'Local AI took longer than 120 s and was stopped.' });
  });

  it('fails when no frame could be read at all', async () => {
    const { llm } = fakeLlm({ read: () => ({ status: 'unclear', value: null, durationMs: 1, errorCode: 'invalid_json', error: 'bad json' }) });
    const svc = service(llm);
    const created = await upload(svc);
    await svc.idle();
    expect(await svc.get('local', created.id)).toMatchObject({ status: 'failed', error: 'The vision model (qwen2.5vl:7b) could not read any of the 3 frames.' });
  });

  it('finishes with no questions when the recording shows none', async () => {
    const { llm, calls } = fakeLlm({ read: () => ok({ questions: [] }) });
    const svc = service(llm);
    const created = await upload(svc);
    await svc.idle();
    expect(await svc.get('local', created.id)).toMatchObject({ status: 'done', questions: [], error: null });
    expect(calls.filter((call) => !call.options.images)).toHaveLength(0);
  });

  it('refuses and removes a file that is not a video', async () => {
    const { llm } = fakeLlm();
    const svc = service(llm);
    const path = join(dir, 'fake.mp4');
    await copyFile('test/fixtures/video-qa/not-a-video.mp4', path);
    await expect(svc.create('local', { path, originalname: 'fake.mp4', size: 19 })).rejects.toThrow(/not a video/);
    await expect(stat(path)).rejects.toThrow();
    expect(prisma.rows.size).toBe(0);
  });

  it('retries a finished recording, refuses while running, and deletes the video with the result', async () => {
    const { llm } = fakeLlm();
    const svc = service(llm);
    const created = await upload(svc);
    await expect(svc.remove('local', created.id)).rejects.toThrow(/Wait until/);
    await svc.idle();
    expect(await svc.retry('local', created.id)).toMatchObject({ status: 'queued', questions: [] });
    await expect(svc.retry('local', created.id)).rejects.toThrow(/already being read/);
    await svc.idle();
    expect((await svc.get('local', created.id)).questions).toHaveLength(3);
    await expect(svc.remove('local', created.id)).resolves.toEqual({ deleted: true });
    await expect(stat(join(dir, 'upload.mp4'))).rejects.toThrow();
    await expect(svc.get('local', created.id)).rejects.toThrow(/not found/);
  });

  it('never deletes a file outside the recordings folder', async () => {
    const { llm } = fakeLlm();
    const svc = service(llm);
    const outside = await mkdtemp(join(tmpdir(), 'applymate-outside-'));
    const path = join(outside, 'keep.mp4');
    await copyFile(QUIZ, path);
    const created = await svc.create('local', { path, originalname: 'keep.mp4', size: 1 });
    await svc.idle();
    await svc.remove('local', created.id);
    expect((await stat(path)).isFile()).toBe(true);
    await rm(outside, { recursive: true, force: true });
  });

  it("keeps each user's recordings private: another user can't list, read, retry or delete them", async () => {
    const { llm } = fakeLlm();
    const svc = service(llm);
    const created = await upload(svc);
    await svc.idle();
    expect(prisma.rows.get(created.id)?.userId).toBe('local');
    expect(await svc.list('user-b')).toEqual([]);
    await expect(svc.get('user-b', created.id)).rejects.toThrow(/not found/);
    await expect(svc.retry('user-b', created.id)).rejects.toThrow(/not found/);
    await expect(svc.remove('user-b', created.id)).rejects.toThrow(/not found/);
    // Still there, untouched, for its owner.
    expect(await svc.list('local')).toHaveLength(1);
    expect(await svc.get('local', created.id)).toMatchObject({ status: 'done' });
    await expect(stat(join(dir, 'upload.mp4'))).resolves.toBeTruthy();
  });

  it('restarts recordings left unfinished when the server stopped', async () => {
    const { llm } = fakeLlm();
    const svc = service(llm);
    const path = join(dir, 'left.mp4');
    await copyFile(QUIZ, path);
    await prisma.videoQa.create({ data: { userId: 'local', fileName: 'left.mp4', storedPath: path, sizeBytes: 1, status: 'reading', progressDone: 2 } });
    await svc.onApplicationBootstrap();
    await svc.idle();
    expect((await svc.list('local'))[0]).toMatchObject({ status: 'done', progressDone: 3 });
  });
});

describe('resolveAnswer', () => {
  const question = { question: 'Pick one', options: ['fs', 'http'], firstSeenSec: 0, frames: 1 };
  it('uses the exact option text for a valid option number, or a matching answer', () => {
    expect(resolveAnswer(question, { answer: 'HTTP module', optionNumber: 2, explanation: '' }).answer).toBe('http');
    expect(resolveAnswer(question, { answer: 'HTTP', optionNumber: 9, explanation: '' })).toMatchObject({ answer: 'http', note: null });
  });
  it('flags an answer that matches no option', () => {
    expect(resolveAnswer(question, { answer: 'net', optionNumber: null, explanation: '' })).toMatchObject({ answer: 'net', note: expect.stringMatching(/not one of the options/) });
  });
});
