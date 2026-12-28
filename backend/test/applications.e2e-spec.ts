import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ApplicationsModule } from '../src/applications/applications.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { actAsUsers, TEST_USER_HEADER } from './helpers/test-user.js';

type Row = { id: string; userId: string; jobId: string; status: string; appliedAt: Date | null; followUpAt: Date | null; notes: string | null; createdAt: Date; updatedAt: Date };

/** Just enough of Prisma for the tracker, kept in memory. Rows are keyed "<userId>:<jobId>". */
function fakePrisma() {
  const jobs = new Map([['job-1', { id: 'job-1', title: 'Senior Node.js Engineer', company: 'Acme' }], ['job-2', { id: 'job-2', title: 'Backend Engineer', company: 'Beta' }], ['job-3', { id: 'job-3', title: 'AI Backend Engineer', company: 'Gamma' }]]);
  const apps = new Map<string, Row>();
  type Key = { userId_jobId: { userId: string; jobId: string } };
  const keyOf = ({ userId_jobId: { userId, jobId } }: Key) => `${userId}:${jobId}`;
  const mine = (userId: string) => [...apps.values()].filter((row) => row.userId === userId);
  const withJob = (row: Row) => ({ ...row, job: jobs.get(row.jobId) });
  return {
    apps,
    job: { findFirst: vi.fn(async ({ where }: { where: { id: string } }) => jobs.get(where.id) ?? null) },
    matchResult: { findMany: vi.fn(async () => []) },
    application: {
      findMany: vi.fn(async ({ where }: { where: { userId: string } }) => mine(where.userId).map(withJob)),
      findUnique: vi.fn(async ({ where }: { where: Key }) => apps.get(keyOf(where)) ?? null),
      upsert: vi.fn(async ({ where, create, update }: { where: Key; create: Partial<Row>; update: Partial<Row> }) => {
        const existing = apps.get(keyOf(where));
        const now = new Date();
        const row: Row = existing
          ? { ...existing, ...update, updatedAt: now }
          : { id: `app-${apps.size + 1}`, status: 'saved', appliedAt: null, followUpAt: null, notes: null, createdAt: now, updatedAt: now, ...create } as Row;
        apps.set(keyOf(where), row);
        return withJob(row);
      }),
      count: vi.fn(async ({ where }: { where: { userId: string; appliedAt: { gte: Date; lte: Date } } }) => mine(where.userId).filter((row) => row.appliedAt && row.appliedAt >= where.appliedAt.gte && row.appliedAt <= where.appliedAt.lte).length),
      groupBy: vi.fn(async ({ where }: { where: { userId: string } }) => Object.entries(mine(where.userId).reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.status]: (acc[row.status] ?? 0) + 1 }), {})).map(([status, n]) => ({ status, _count: { _all: n } }))),
    },
  };
}

describe('Applications (HTTP)', () => {
  let app: INestApplication;
  const prisma = fakePrisma();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [ApplicationsModule] })
      .useMocker((token) => (token === PrismaService ? prisma : undefined))
      .compile();
    app = moduleRef.createNestApplication();
    actAsUsers(app);
    await app.init();
  });
  afterAll(async () => { await app.close(); });

  const server = () => app.getHttpServer();

  it('"Did you apply?" yes: status applied, appliedAt set, follow-up in 7 days, counted this week', async () => {
    const response = await request(server()).put('/applications/job-1/status').send({ status: 'applied' }).expect(200);
    expect(response.body).toMatchObject({ jobId: 'job-1', status: 'applied', job: { title: 'Senior Node.js Engineer' } });
    expect(Date.now() - Date.parse(response.body.appliedAt)).toBeLessThan(5000);
    expect(response.body.followUpDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await request(server()).get('/applications/stats').expect(200)).body).toMatchObject({ appliedThisWeek: 1, byStatus: { applied: 1, saved: 0 }, overdue: 0 });
  });

  it('moves through replied → interview → offer and keeps the first applied date', async () => {
    const first = prisma.apps.get('local:job-1')?.appliedAt?.toISOString();
    for (const status of ['replied', 'interview', 'offer']) {
      const response = await request(server()).put('/applications/job-1/status').send({ status }).expect(200);
      expect(response.body).toMatchObject({ status, appliedAt: first });
    }
  });

  it('"No, save it": saved, not counted as applied', async () => {
    await request(server()).put('/applications/job-2/status').send({ status: 'saved' }).expect(200);
    expect((await request(server()).get('/applications/stats')).body).toMatchObject({ appliedThisWeek: 1, byStatus: { saved: 1, offer: 1 } });
  });

  it('a past follow-up date puts the job at the top as overdue', async () => {
    await request(server()).put('/applications/job-3/status').send({ status: 'applied' }).expect(200);
    await request(server()).patch('/applications/job-2').send({ followUpDate: '2026-01-02', notes: '  Call Priya  ' }).expect(200);
    const list = (await request(server()).get('/applications').expect(200)).body as Array<{ jobId: string; followUp: string; notes: string | null; followUpDate: string }>;
    expect(list.map((row) => [row.jobId, row.followUp])).toEqual([['job-2', 'overdue'], ['job-3', 'upcoming'], ['job-1', 'none']]);
    expect(list[0]).toMatchObject({ notes: 'Call Priya', followUpDate: '2026-01-02' });
    expect((await request(server()).get('/applications/stats')).body.overdue).toBe(1);
  });

  it('clearing the follow-up removes the overdue flag', async () => {
    await request(server()).patch('/applications/job-2').send({ followUpDate: null }).expect(200);
    const list = (await request(server()).get('/applications')).body as Array<{ jobId: string; followUp: string }>;
    expect(list.find((row) => row.jobId === 'job-2')?.followUp).toBe('none');
  });

  it("keeps each user's tracker separate: another user starts empty and never changes mine", async () => {
    const before = (await request(server()).get('/applications').expect(200)).body as Array<{ jobId: string; status: string }>;
    expect(before.length).toBeGreaterThan(0);
    expect((await request(server()).get('/applications').set(TEST_USER_HEADER, 'user-b').expect(200)).body).toEqual([]);
    expect((await request(server()).get('/applications/stats').set(TEST_USER_HEADER, 'user-b')).body).toMatchObject({ appliedThisWeek: 0, overdue: 0, byStatus: { applied: 0, offer: 0 } });
    // user-b tracks the same job: a new row of their own; mine is unchanged.
    await request(server()).put('/applications/job-1/status').set(TEST_USER_HEADER, 'user-b').send({ status: 'saved' }).expect(200);
    expect(prisma.apps.get('user-b:job-1')).toMatchObject({ userId: 'user-b', status: 'saved' });
    expect(prisma.apps.get('local:job-1')).toMatchObject({ userId: 'local', status: 'offer' });
    expect((await request(server()).get('/applications')).body).toEqual(before);
  });

  it.each([
    ['an unknown status', 'put', '/applications/job-1/status', { status: 'ghosted' }, 400, /status/],
    ['a bad date', 'patch', '/applications/job-1', { followUpDate: '31/12/2026' }, 400, /Use a date like 2026-12-31/],
    ['an empty update', 'patch', '/applications/job-1', {}, 400, /Nothing to update/],
    ['an unknown job', 'put', '/applications/nope/status', { status: 'applied' }, 404, /Job not found/],
  ] as const)('rejects %s', async (_name, method, path, body, status, message) => {
    const response = await request(server())[method](path).send(body).expect(status);
    expect(JSON.stringify(response.body.message)).toMatch(message);
  });
});
