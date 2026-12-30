import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { fakeUsers } from './helpers/fake-users.js';
import { RefreshService } from '../src/sources/refresh/refresh.service.js';

// Boots the whole app, as `npm start` does, so upload settings of one module
// cannot leak into another. Database and job sources are fakes; files go to
// temporary folders, so real data and storage/resumes are never touched.
function fakePrisma() {
  const resumes: Array<Record<string, unknown>> = [];
  return {
    resumes,
    user: fakeUsers().user,
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
    resume: {
      findFirst: async () => [...resumes].reverse().find((row) => row.active) ?? null,
      updateMany: async () => { for (const row of resumes) row.active = false; return { count: resumes.length }; },
      create: async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `r${resumes.length + 1}`, ...data, updatedAt: new Date() }; resumes.push(row); return row; },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(resumes.find((row) => row.id === where.id)!, data),
    },
  };
}

describe('Uploads in the full app', () => {
  let app: INestApplication;
  let resumeDir: string;
  let prisma: ReturnType<typeof fakePrisma>;
  const saved = { ...process.env };

  beforeEach(async () => {
    resumeDir = await mkdtemp(join(tmpdir(), 'applymate-app-resumes-'));
    process.env.RESUME_STORAGE_DIR = resumeDir;
    // Sign-in has its own test (auth.e2e-spec.ts); this one is about uploads.
    process.env.AUTH_MODE = 'off';
    prisma = fakePrisma();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(prisma)
      .overrideProvider(RefreshService).useValue({ refresh: async () => ({ sources: {} }) })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    process.env = { ...saved };
    await rm(resumeDir, { recursive: true, force: true });
  });

  it('uploads a PDF resume', async () => {
    const response = await request(app.getHttpServer())
      .post('/resume')
      .attach('file', 'test/fixtures/resumes/sample-resume.pdf', { contentType: 'application/pdf' });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body).toMatchObject({ fileName: 'sample-resume.pdf', active: true });
    expect(await readdir(resumeDir)).toHaveLength(1);
  });

  it('has no Video Q&A routes any more (removed, D-049)', async () => {
    for (const path of ['/video-qa', '/video-qa/browser']) {
      await request(app.getHttpServer()).get(path).expect(404);
      await request(app.getHttpServer()).post(path).send({}).expect(404);
    }
  });
});
