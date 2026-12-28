import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AiQueue } from '../ai/ai.queue.js';
import type { MatchService } from '../ai/match.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ResumesService } from '../resumes/resumes.service.js';
import type { VideoQaService } from '../video-qa/video-qa.service.js';
import { AccountService } from './account.service.js';

const B = { id: 'user-b', email: 'b@example.com' };

describe('AccountService.delete', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'applymate-account-'));
    for (const folder of ['', 'user-b', 'user-c']) await mkdir(join(dir, folder), { recursive: true });
    await writeFile(join(dir, 'mine-local.pdf'), 'local');
    await writeFile(join(dir, 'user-b', 'b.pdf'), 'b');
    await writeFile(join(dir, 'user-c', 'c.pdf'), 'c');
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  function setup(videoBusy = false) {
    const prisma = { user: { deleteMany: vi.fn(async () => ({ count: 1 })) } };
    const videoQa = {
      filesOf: vi.fn(async () => { if (videoBusy) throw new ConflictException('A screen recording is still being read.'); return ['/rec/b.mp4']; }),
      removeFiles: vi.fn(async () => undefined),
    };
    const queue = new AiQueue();
    const matches = { lastRanking: new Map([['user-b', { method: 'title', at: new Date(), jobIds: [] }]]) };
    const resumes = new ResumesService(prisma as unknown as PrismaService, new ConfigService({ RESUME_STORAGE_DIR: dir }));
    const service = new AccountService(prisma as unknown as PrismaService, resumes, videoQa as unknown as VideoQaService, queue, matches as unknown as MatchService);
    return { prisma, videoQa, queue, matches, service };
  }

  it("deletes the user's rows, resume folder and recordings, and drops their waiting AI work", async () => {
    const { prisma, videoQa, queue, matches, service } = setup();
    const gate = new Promise<void>(() => undefined);
    void queue.enqueue('busy', () => gate, 'busy', 'user-c').catch(() => undefined);
    const waiting = expect(queue.enqueue('job-1', async () => 'never', 'job-1', 'user-b')).rejects.toThrow('The account was deleted.');
    await expect(service.delete(B, ' B@Example.com ')).resolves.toEqual({ deleted: true });
    expect(prisma.user.deleteMany).toHaveBeenCalledWith({ where: { id: 'user-b' } });
    expect(videoQa.removeFiles).toHaveBeenCalledWith(['/rec/b.mp4']);
    await waiting;
    expect(queue.has('job-1', 'user-b')).toBe(false);
    expect(matches.lastRanking.has('user-b')).toBe(false);
    // Only user-b's folder: the local resume and other users' files stay.
    expect((await readdir(dir)).sort()).toEqual(['mine-local.pdf', 'user-c']);
    expect(await readdir(join(dir, 'user-c'))).toEqual(['c.pdf']);
    queue.onModuleDestroy();
  });

  it('refuses the local user, a wrong confirmation, and a recording still being read; nothing is deleted', async () => {
    const { prisma, service } = setup();
    await expect(service.delete({ id: 'local', email: 'local@applymate.local' }, 'local@applymate.local')).rejects.toThrow('The local user cannot be deleted');
    await expect(service.delete(B, 'someone@example.com')).rejects.toThrow('Type your email address to confirm.');
    await expect(service.delete(B, undefined)).rejects.toThrow('Type your email address to confirm.');
    const busy = setup(true);
    await expect(busy.service.delete(B, B.email)).rejects.toThrow('still being read');
    expect(prisma.user.deleteMany).not.toHaveBeenCalled();
    expect(busy.prisma.user.deleteMany).not.toHaveBeenCalled();
    expect(await readdir(join(dir, 'user-b'))).toEqual(['b.pdf']);
  });

  it('never deletes the local resume folder', async () => {
    const { prisma } = setup();
    const resumes = new ResumesService(prisma as unknown as PrismaService, new ConfigService({ RESUME_STORAGE_DIR: dir }));
    await expect(resumes.removeFilesOf('local')).rejects.toThrow('never deleted');
    await expect(resumes.removeFilesOf('..')).resolves.toBeUndefined(); // "..": sanitised to "__", inside the folder, absent
    expect((await readdir(dir)).sort()).toEqual(['mine-local.pdf', 'user-b', 'user-c']);
  });
});
