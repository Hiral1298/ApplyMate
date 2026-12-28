import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import request from 'supertest';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ResumesController } from '../src/resumes/resumes.controller.js';
import { ResumesService } from '../src/resumes/resumes.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { actAsUsers, TEST_USER_HEADER } from './helpers/test-user.js';

// Uses an in-memory resume table and a temporary folder, so the real
// database and storage/resumes are never touched.
function memoryPrisma() {
  const rows: Array<Record<string, unknown>> = [];
  const resume = {
    findFirst: vi.fn(async ({ where }: { where: { userId: string } }) => [...rows].reverse().find((row) => row.active && row.userId === where.userId) ?? null),
    updateMany: vi.fn(async ({ where }: { where: { userId: string } }) => { let count = 0; for (const row of rows) if (row.active && row.userId === where.userId) { row.active = false; count += 1; } return { count }; }),
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `r${rows.length + 1}`, ...data, updatedAt: new Date() }; rows.push(row); return row; }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(rows.find((row) => row.id === where.id)!, data)),
  };
  return { rows, resume, $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)) };
}

describe('Resume upload (HTTP)', () => {
  let app: INestApplication;
  let dir: string;
  let prisma: ReturnType<typeof memoryPrisma>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'applymate-resume-'));
    prisma = memoryPrisma();
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ RESUME_STORAGE_DIR: dir })] })],
      controllers: [ResumesController],
      providers: [ResumesService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    app = moduleRef.createNestApplication();
    actAsUsers(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('uploads a PDF, extracts its text, stores the file and makes it active', async () => {
    const response = await request(app.getHttpServer())
      .post('/resume')
      .attach('file', 'test/fixtures/resumes/sample-resume.pdf', { contentType: 'application/pdf' })
      .expect(201);
    expect(response.body.text).toContain('Senior Node.js NestJS TypeScript engineer');
    expect(response.body.active).toBe(true);
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^\d+-sample-resume\.pdf$/);
    expect(await readFile(join(dir, files[0]))).toEqual(await readFile('test/fixtures/resumes/sample-resume.pdf'));
  });

  it("keeps each user's resume separate: own folder, own active resume, never replaces mine", async () => {
    const server = app.getHttpServer();
    await request(server).post('/resume').attach('file', 'test/fixtures/resumes/sample-resume.pdf', { contentType: 'application/pdf' }).expect(201);
    const mine = (await request(server).get('/resume').expect(200)).body;
    expect(mine).toMatchObject({ userId: 'local', active: true });
    // Another user has no resume yet, and cannot see or edit mine.
    expect((await request(server).get('/resume').set(TEST_USER_HEADER, 'user-b').expect(200)).body).toEqual({});
    await request(server).post('/resume/text').set(TEST_USER_HEADER, 'user-b').send({ text: 'Not my resume' }).expect(400);
    // Their upload goes into their own folder and leaves mine active.
    await request(server).post('/resume').set(TEST_USER_HEADER, 'user-b').attach('file', 'test/fixtures/resumes/sample-resume.docx').expect(201);
    expect(await readdir(join(dir, 'user-b'))).toEqual([expect.stringMatching(/^\d+-sample-resume\.docx$/)]);
    expect(prisma.rows.filter((row) => row.active).map((row) => row.userId).toSorted((a, b) => String(a).localeCompare(String(b)))).toEqual(['local', 'user-b']);
    expect((await request(server).get('/resume').expect(200)).body).toMatchObject({ id: mine.id, text: mine.text });
  });

  it('uploads a DOCX and keeps only one active resume', async () => {
    await request(app.getHttpServer()).post('/resume').attach('file', 'test/fixtures/resumes/sample-resume.pdf', { contentType: 'application/pdf' }).expect(201);
    const response = await request(app.getHttpServer())
      .post('/resume')
      .attach('file', 'test/fixtures/resumes/sample-resume.docx', { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
      .expect(201);
    expect(response.body.text).toContain('Backend engineer, NestJS and PostgreSQL');
    expect(prisma.rows.filter((row) => row.active)).toHaveLength(1);
    const active = await request(app.getHttpServer()).get('/resume').expect(200);
    expect(active.body.fileName).toBe('sample-resume.docx');
  });

  it('keeps a scanned PDF but warns that no text was found', async () => {
    const response = await request(app.getHttpServer())
      .post('/resume')
      .attach('file', 'test/fixtures/resumes/scanned-no-text.pdf', { contentType: 'application/pdf' })
      .expect(201);
    expect(response.body.warning).toMatch(/paste the text/);
  });

  it.each([
    ['no file', undefined, undefined, /resume file is required/],
    ['wrong type', 'test/fixtures/resumes/sample-resume.pdf', 'text/plain', /Only PDF or DOCX/],
    ['DOCX bytes labelled as PDF', 'test/fixtures/resumes/sample-resume.docx', 'application/pdf', /not a valid PDF/],
    ['damaged PDF', 'test/fixtures/resumes/damaged.pdf', 'application/pdf', /could not be read/],
  ])('rejects %s with 400 and stores nothing', async (_name, path, contentType, message) => {
    const req = request(app.getHttpServer()).post('/resume');
    const response = await (path ? req.attach('file', path, { contentType: contentType! }) : req).expect(400);
    expect(response.body.message).toMatch(message);
    expect(await readdir(dir)).toEqual([]);
    expect(prisma.rows).toHaveLength(0);
  });

  it.each([
    ['a PDF the browser sent as application/octet-stream', 'test/fixtures/resumes/sample-resume.pdf', 'application/octet-stream', 'application/pdf', 'Senior Node.js NestJS TypeScript engineer'],
    ['a DOCX the browser sent as application/octet-stream', 'test/fixtures/resumes/sample-resume.docx', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Backend engineer, NestJS and PostgreSQL'],
  ])('accepts %s, judged by its name and contents', async (_name, path, contentType, storedType, text) => {
    const response = await request(app.getHttpServer()).post('/resume').attach('file', path, { contentType }).expect(201);
    expect(response.body.text).toContain(text);
    expect(response.body.mimeType).toBe(storedType);
  });

  it('accepts a PDF whose header comes after a few leading bytes (allowed by the PDF standard)', async () => {
    const pdf = await readFile('test/fixtures/resumes/sample-resume.pdf');
    const shifted = Buffer.concat([Buffer.from('\r\n\uFEFF'), pdf]);
    const response = await request(app.getHttpServer()).post('/resume').attach('file', shifted, { filename: 'exported.pdf', contentType: 'application/pdf' });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body.text).toContain('Senior Node.js NestJS TypeScript engineer');
  });

  it.each([
    ['a generic type with a .txt name', 'notes.txt', 'application/octet-stream', /Only PDF or DOCX/],
    ['a generic type with a .pdf name but no PDF inside', 'fake.pdf', 'application/octet-stream', /not a valid PDF/],
    ['a .doc (old Word) file', 'old.doc', 'application/msword', /Only PDF or DOCX/],
  ])('still rejects %s', async (_name, filename, contentType, message) => {
    const response = await request(app.getHttpServer()).post('/resume').attach('file', Buffer.from('just some text, not a resume file'), { filename, contentType }).expect(400);
    expect(response.body.message).toMatch(message);
    expect(await readdir(dir)).toEqual([]);
  });

  it('takes the text the browser read, keeps no file, and checks the name and text (D-044)', async () => {
    const server = app.getHttpServer();
    const response = await request(server).post('/resume/read').send({ fileName: 'my resume.docx', text: '  Senior Node.js engineer\n' }).expect(201);
    expect(response.body).toMatchObject({ fileName: 'my resume.docx', text: 'Senior Node.js engineer', filePath: '', active: true, userId: 'local' });
    expect(await readdir(dir)).toEqual([]);
    // Only PDF and DOCX names, and some text.
    expect((await request(server).post('/resume/read').send({ fileName: 'resume.exe', text: 'x' }).expect(400)).body.message).toBe('Only PDF or DOCX files are allowed');
    expect((await request(server).post('/resume/read').send({ fileName: 'resume.pdf', text: '   ' }).expect(400)).body.message).toBe('No text was read from the file.');
    await request(server).post('/resume/read').send({ fileName: 'resume.pdf', text: 'x'.repeat(90_001) }).expect(400);
    // Another user's read resume is theirs alone.
    await request(server).post('/resume/read').set(TEST_USER_HEADER, 'user-b').send({ fileName: 'b.pdf', text: 'Other person' }).expect(201);
    expect((await request(server).get('/resume').expect(200)).body.text).toBe('Senior Node.js engineer');
  });

  it('rejects files over 5 MB', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 10, 32)]);
    await request(app.getHttpServer()).post('/resume').attach('file', big, { filename: 'big.pdf', contentType: 'application/pdf' }).expect(413);
    expect(await readdir(dir)).toEqual([]);
  });

  it('saves edited text, and refuses empty text', async () => {
    await request(app.getHttpServer()).post('/resume').attach('file', 'test/fixtures/resumes/sample-resume.pdf', { contentType: 'application/pdf' }).expect(201);
    const saved = await request(app.getHttpServer()).post('/resume/text').send({ text: 'Edited resume text' }).expect(201);
    expect(saved.body.text).toBe('Edited resume text');
    await request(app.getHttpServer()).post('/resume/text').send({ text: '   ' }).expect(400);
  });
});
