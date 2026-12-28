import { defaultStorageDir, runMode } from '../common/run-mode.js';
import { BrowserFoundSchema, BrowserFrameSchema, BrowserRunSchema, parseOrThrow } from './video-qa-browser.schemas.js';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type VideoQa } from '@prisma/client';
import { mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { OllamaLlmService } from '../ai/ollama.service.js';
import type { LlmResponse } from '../ai/llm.service.interface.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { extractFrames, ffmpegPath, probeVideo, runFfmpegWith, VideoReadError, type RunFfmpeg } from './frame-extractor.js';
import { mergeQuestions, normalizeQuestion, type FrameQuestion, type MergedQuestion } from './question-merge.js';
import {
  ANSWER_SYSTEM, AnswerSchema, answerPrompt, FrameQuestionsSchema, READ_PROMPT, READ_SYSTEM,
  type VideoQaItem,
} from './video-qa.schemas.js';

export function videoStorageDir(config: ConfigService): string {
  return config.get<string>('VIDEO_STORAGE_DIR') ?? defaultStorageDir(resolve(import.meta.dirname, '..', '..', '..'), 'recordings');
}

export const RUN_FFMPEG = Symbol('RUN_FFMPEG');

const RUNNING = ['queued', 'extracting', 'reading', 'answering'] as const;
/** Errors that stop the whole run: every later call would fail the same way. */
const FATAL_AI_ERRORS = new Set(['daily_limit', 'ollama_down', 'ai_unreachable', 'model_missing', 'not_configured']);

export const DEFAULT_VISION_MODEL = 'qwen2.5vl:7b';
export const DEFAULT_MAX_FRAMES = 120;

class StopRun extends Error {}

/** The stored row as the API returns it: no local file path. */
export type VideoQaView = Omit<VideoQa, 'storedPath' | 'questions'> & { questions: VideoQaItem[] };

export function toView(row: VideoQa): VideoQaView {
  const { storedPath: _storedPath, questions, ...rest } = row;
  return { ...rest, questions: Array.isArray(questions) ? questions as unknown as VideoQaItem[] : [] };
}

/** Uses the option's exact text when the model picked one; flags answers that match no option. */
export function resolveAnswer(question: MergedQuestion, value: { answer: string; optionNumber?: number | null; explanation: string }): Pick<VideoQaItem, 'answer' | 'explanation' | 'note'> {
  const explanation = value.explanation.trim();
  if (question.options.length === 0) return { answer: value.answer.trim(), explanation, note: null };
  const picked = value.optionNumber;
  if (typeof picked === 'number' && picked >= 1 && picked <= question.options.length) {
    return { answer: question.options[picked - 1], explanation, note: null };
  }
  const byText = question.options.find((option) => normalizeQuestion(option) === normalizeQuestion(value.answer));
  if (byText) return { answer: byText, explanation, note: null };
  return { answer: value.answer.trim(), explanation, note: 'This answer is not one of the options shown. Check it.' };
}

@Injectable()
export class VideoQaService implements OnApplicationBootstrap {
  private readonly logger = new Logger(VideoQaService.name);
  private readonly run: RunFfmpeg;
  private chain: Promise<void> = Promise.resolve();
  private readonly waiting = new Set<string>();
  private current: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly llm: OllamaLlmService,
    @Optional() @Inject(RUN_FFMPEG) run?: RunFfmpeg,
  ) {
    this.run = run ?? runFfmpegWith(ffmpegPath(this.config.get<string>('FFMPEG_PATH')));
  }

  /** <project>/storage/recordings, whatever folder the server was started from. */
  get storageDir(): string {
    return videoStorageDir(this.config);
  }

  get visionModel(): string {
    return this.config.get<string>('VISION_MODEL') || DEFAULT_VISION_MODEL;
  }

  private get maxFrames(): number {
    const value = Number(this.config.get<string>('VIDEO_QA_MAX_FRAMES'));
    return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX_FRAMES;
  }

  /** Picks up recordings that were still being read when the server stopped. */
  async onApplicationBootstrap() {
    // Serverless: every cold start would pick them up again, and nothing may run after a response.
    if (runMode() === 'serverless') return;
    const unfinished = await this.prisma.videoQa.findMany({
      where: { status: { in: [...RUNNING] } },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    for (const { id } of unfinished) {
      await this.prisma.videoQa.update({ where: { id }, data: { status: 'queued', progressDone: 0, progressTotal: 0 } });
      this.enqueue(id);
    }
  }

  /** Saves the uploaded recording (already on disk) and queues it. A file that is not a video is removed and refused. */
  async create(userId: string, file: { path: string; originalname: string; size: number }): Promise<VideoQaView> {
    let durationSec: number | null;
    try {
      durationSec = await probeVideo(this.run, file.path);
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw new BadRequestException(error instanceof VideoReadError ? error.message : 'This file could not be read as a video.');
    }
    const row = await this.prisma.videoQa.create({
      data: { userId, fileName: file.originalname.slice(0, 200), storedPath: file.path, sizeBytes: file.size, durationSec },
    });
    this.enqueue(row.id);
    return toView(row);
  }

  async list(userId: string): Promise<VideoQaView[]> {
    await this.stopAbandoned(userId);
    const rows = await this.prisma.videoQa.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map(toView);
  }

  /** Another user's recording is "not found", the same as a missing one. */
  private owned(userId: string, id: string) {
    return this.prisma.videoQa.findFirst({ where: { id, userId } });
  }

  async get(userId: string, id: string): Promise<VideoQaView> {
    await this.stopAbandoned(userId);
    const row = await this.owned(userId, id);
    if (!row) throw new NotFoundException('Recording not found');
    return toView(row);
  }

  async retry(userId: string, id: string): Promise<VideoQaView> {
    const row = await this.owned(userId, id);
    if (!row) throw new NotFoundException('Recording not found');
    if ((RUNNING as readonly string[]).includes(row.status)) throw new ConflictException('This recording is already being read.');
    if (!row.storedPath) throw new BadRequestException('This recording was read in your browser and is not kept. Choose the file again.');
    const updated = await this.prisma.videoQa.update({
      where: { id },
      data: { status: 'queued', error: null, progressDone: 0, progressTotal: 0, questions: [] },
    });
    this.enqueue(id);
    return toView(updated);
  }

  /** Deletes the result and its video file. Refused while the recording is being read. */
  async remove(userId: string, id: string): Promise<{ deleted: true }> {
    const row = await this.owned(userId, id);
    if (!row) throw new NotFoundException('Recording not found');
    if (this.current === id || this.waiting.has(id)) throw new ConflictException('Wait until this recording is finished, then delete it.');
    await this.prisma.videoQa.delete({ where: { id } });
    await this.removeFile(row.storedPath);
    return { deleted: true };
  }

  /** Only ever deletes inside storage/recordings. A recording read in the browser has no file (''). */
  private async removeFile(path: string): Promise<void> {
    if (!path) return;
    const inside = relative(this.storageDir, path);
    if (inside && !inside.startsWith('..') && !isAbsolute(inside)) await unlink(path).catch(() => undefined);
  }

  // ---- Part 6 (D-044): the browser takes the frames; each step is one request. ----

  /** A run read in a browser whose page was closed: no step for 15 minutes. */
  private async stopAbandoned(userId: string) {
    if (runMode() !== 'serverless') return;
    await this.prisma.videoQa.updateMany({
      where: { userId, storedPath: '', status: { in: ['reading', 'answering'] }, updatedAt: { lt: new Date(Date.now() - 15 * 60 * 1000) } },
      data: { status: 'failed', error: 'Stopped: the page was closed while this recording was being read. Choose the file again.' },
    });
  }

  /** Starts a run whose frames the browser took: nothing is uploaded but the frames, one per request. */
  async createFromBrowser(userId: string, body: unknown): Promise<VideoQaView> {
    const input = parseOrThrow(BrowserRunSchema, body);
    if (input.frameCount > this.maxFrames) throw new BadRequestException(`At most ${this.maxFrames} frames.`);
    const row = await this.prisma.videoQa.create({
      data: { userId, fileName: input.fileName, storedPath: '', sizeBytes: input.sizeBytes, durationSec: input.durationSec, frameCount: input.frameCount, status: 'reading', progressTotal: input.frameCount },
    });
    return toView(row);
  }

  /** Reads the questions on one frame (a JPEG from the browser). The questions go back to the browser, which keeps them. */
  async readBrowserFrame(userId: string, id: string, body: unknown): Promise<{ questions: FrameQuestion[]; unreadable: boolean }> {
    const input = parseOrThrow(BrowserFrameSchema, body);
    const row = await this.browserRun(userId, id, 'reading');
    const response = await this.llm.generateJson(READ_PROMPT, FrameQuestionsSchema, {
      model: this.visionModel,
      images: [input.image],
      system: READ_SYSTEM,
      timeoutMs: Number(this.config.get<string>('VISION_TIMEOUT_MS')) || 240_000,
      userId: row.userId,
    });
    await this.failIfFatal(id, response);
    await this.prisma.videoQa.update({ where: { id }, data: { progressDone: { increment: 1 } } });
    if (response.status !== 'ok' || !response.value) return { questions: [], unreadable: true };
    return { questions: response.value.questions.map((item) => ({ ...item, seconds: input.seconds })), unreadable: false };
  }

  /** All frames read: merges the questions the browser kept, then the answers start. */
  async finishBrowserReading(userId: string, id: string, body: unknown): Promise<VideoQaView> {
    const input = parseOrThrow(BrowserFoundSchema, body);
    const row = await this.browserRun(userId, id, 'reading');
    if (row.frameCount > 0 && input.unreadable >= row.frameCount) {
      await this.update(id, { status: 'failed', error: `The vision model (${this.visionModel}) could not read any of the ${row.frameCount} frames.` });
      return this.get(userId, id);
    }
    const merged = mergeQuestions(input.found);
    const items: VideoQaItem[] = merged.map((question) => ({
      question: question.question, options: question.options, answer: null, explanation: '', answerSource: 'ai', note: null,
      firstSeenSec: question.firstSeenSec, frames: question.frames,
    }));
    const skipped = input.unreadable ? `${input.unreadable} of ${row.frameCount} frames could not be read.` : null;
    await this.update(id, {
      status: items.length ? 'answering' : 'done', progressDone: 0, progressTotal: items.length, error: skipped,
      questions: items as unknown as Prisma.InputJsonValue,
    });
    return this.get(userId, id);
  }

  /** Answers the next question. The page asks again until the run is done. */
  async answerBrowserStep(userId: string, id: string): Promise<VideoQaView> {
    const row = await this.browserRun(userId, id, 'answering');
    const items = (Array.isArray(row.questions) ? row.questions : []) as unknown as VideoQaItem[];
    const index = row.progressDone;
    const question = items[index];
    if (!question) {
      await this.update(id, { status: 'done' });
      return this.get(userId, id);
    }
    const response = await this.llm.generateJson(answerPrompt(question.question, question.options), AnswerSchema, { system: ANSWER_SYSTEM, userId: row.userId });
    await this.failIfFatal(id, response);
    items[index] = response.status === 'ok' && response.value
      ? { ...question, ...resolveAnswer({ ...question }, response.value) }
      : { ...question, note: response.error ?? 'The AI could not answer this question.' };
    // Only if no other tab answered it meanwhile.
    await this.prisma.videoQa.updateMany({
      where: { id, progressDone: index },
      data: { progressDone: index + 1, questions: items as unknown as Prisma.InputJsonValue, ...(index + 1 >= items.length ? { status: 'done' } : {}) },
    });
    return this.get(userId, id);
  }

  private async browserRun(userId: string, id: string, status: 'reading' | 'answering') {
    const row = await this.owned(userId, id);
    if (!row) throw new NotFoundException('Recording not found');
    if (row.storedPath) throw new BadRequestException('This recording is read on the server.');
    if (row.status !== status) throw new ConflictException(row.status === 'failed' ? (row.error ?? 'This recording failed.') : `This recording is ${row.status}, not ${status}.`);
    return row;
  }

  /** Like stopIfFatal, for one request: the run fails, and the page is told why. */
  private async failIfFatal(id: string, response: LlmResponse<unknown>) {
    if (response.status !== 'ok' && response.errorCode && FATAL_AI_ERRORS.has(response.errorCode)) {
      const message = response.error ?? 'The AI is not available.';
      await this.update(id, { status: 'failed', error: message });
      throw new ConflictException(message);
    }
  }

  /** Account deletion, step 1: the user's video files, refused while one of them is being read. */
  async filesOf(userId: string): Promise<string[]> {
    const rows = await this.prisma.videoQa.findMany({ where: { userId }, select: { id: true, storedPath: true } });
    if (rows.some((row) => this.current === row.id || this.waiting.has(row.id))) {
      throw new ConflictException('A screen recording is still being read. Try again when it is finished.');
    }
    return rows.map((row) => row.storedPath);
  }

  /** Account deletion, step 2 (after the rows are gone): delete the files. */
  async removeFiles(paths: string[]): Promise<void> {
    for (const path of paths) await this.removeFile(path);
  }

  /** Recordings are read one at a time: the local models cannot share the memory. */
  enqueue(id: string) {
    if (this.waiting.has(id)) return;
    this.waiting.add(id);
    this.chain = this.chain.then(async () => {
      this.waiting.delete(id);
      this.current = id;
      try {
        await this.process(id);
      } finally {
        this.current = null;
      }
    }).catch((error: unknown) => this.logger.error(`Video Q&A ${id} stopped: ${error instanceof Error ? error.message : String(error)}`));
  }

  /** Resolves once every queued recording has been processed (for tests). */
  idle(): Promise<void> {
    return this.chain;
  }

  private async update(id: string, data: Prisma.VideoQaUpdateInput) {
    await this.prisma.videoQa.update({ where: { id }, data });
  }

  private stopIfFatal(response: LlmResponse<unknown>) {
    if (response.status !== 'ok' && response.errorCode && FATAL_AI_ERRORS.has(response.errorCode)) {
      throw new StopRun(response.error ?? 'The local AI is not available.');
    }
  }

  async process(id: string): Promise<void> {
    const row = await this.prisma.videoQa.findUnique({ where: { id } });
    if (!row) return;
    const workDir = await mkdtemp(join(tmpdir(), 'applymate-frames-'));
    try {
      await this.update(id, { status: 'extracting', error: null, progressDone: 0, progressTotal: 0, questions: [] });
      const { durationSec, frames } = await extractFrames(this.run, row.storedPath, workDir, this.maxFrames);

      await this.update(id, { status: 'reading', durationSec, frameCount: frames.length, progressTotal: frames.length });
      const found: FrameQuestion[] = [];
      let unreadable = 0;
      for (const [index, frame] of frames.entries()) {
        const image = (await readFile(frame.file)).toString('base64');
        const response = await this.llm.generateJson(READ_PROMPT, FrameQuestionsSchema, {
          model: this.visionModel,
          images: [image],
          system: READ_SYSTEM,
          userId: row.userId,
          timeoutMs: Number(this.config.get<string>('VISION_TIMEOUT_MS')) || 300_000,
        });
        this.stopIfFatal(response);
        if (response.status === 'ok' && response.value) {
          for (const item of response.value.questions) found.push({ ...item, seconds: frame.seconds });
        } else {
          unreadable += 1;
        }
        await this.update(id, { progressDone: index + 1 });
      }
      if (unreadable === frames.length) {
        throw new StopRun(`The vision model (${this.visionModel}) could not read any of the ${frames.length} frames.`);
      }

      const merged = mergeQuestions(found);
      const items: VideoQaItem[] = merged.map((question) => ({
        question: question.question,
        options: question.options,
        answer: null,
        explanation: '',
        answerSource: 'ai',
        note: null,
        firstSeenSec: question.firstSeenSec,
        frames: question.frames,
      }));
      await this.update(id, { status: 'answering', progressDone: 0, progressTotal: items.length, questions: items as unknown as Prisma.InputJsonValue });

      for (const [index, question] of merged.entries()) {
        const response = await this.llm.generateJson(answerPrompt(question.question, question.options), AnswerSchema, { system: ANSWER_SYSTEM, userId: row.userId });
        this.stopIfFatal(response);
        items[index] = response.status === 'ok' && response.value
          ? { ...items[index], ...resolveAnswer(question, response.value) }
          : { ...items[index], note: response.error ?? 'The local AI could not answer this question.' };
        await this.update(id, { progressDone: index + 1, questions: items as unknown as Prisma.InputJsonValue });
      }

      const skipped = unreadable ? `${unreadable} of ${frames.length} frames could not be read.` : null;
      await this.update(id, { status: 'done', error: skipped });
    } catch (error) {
      const message = error instanceof StopRun || error instanceof VideoReadError
        ? error.message
        : 'Something went wrong while reading this recording. Try again.';
      if (!(error instanceof StopRun || error instanceof VideoReadError)) this.logger.error(error instanceof Error ? error.stack : String(error));
      await this.update(id, { status: 'failed', error: message });
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }
}
