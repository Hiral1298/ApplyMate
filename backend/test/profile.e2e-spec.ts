import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ProfileModule } from '../src/profile/profile.module.js';
import { fakeUsers } from './helpers/fake-users.js';
import { actAsUsers, TEST_USER_HEADER } from './helpers/test-user.js';

describe('Profile (HTTP, D-041)', () => {
  let app: INestApplication;
  const db = fakeUsers();

  beforeAll(async () => {
    await db.user.upsert({ where: { id: 'local' }, create: { id: 'local', email: 'local@applymate.local', roles: ['node-backend'], seniority: 'senior', workModes: ['india', 'visa', 'uae'], onboardedAt: new Date() }, update: {} });
    await db.user.upsert({ where: { id: 'user-b' }, create: { id: 'user-b', email: 'b@example.com' }, update: {} });
    const moduleRef = await Test.createTestingModule({ imports: [ProfileModule] })
      .useMocker((token) => (token === PrismaService ? { user: db.user } : undefined))
      .compile();
    app = moduleRef.createNestApplication();
    actAsUsers(app);
    await app.init();
  });
  afterAll(async () => { await app.close(); });

  it('returns the profile with the choices the form offers', async () => {
    const response = await request(app.getHttpServer()).get('/profile').expect(200);
    expect(response.body).toMatchObject({ roles: ['node-backend'], seniority: 'senior', workModes: ['india', 'visa', 'uae'], country: 'IN', onboarded: true });
    expect(response.body.options.roles.map((role: { value: string }) => role.value)).toEqual(['node-backend', 'backend', 'full-stack', 'frontend', 'mobile', 'ai-ml', 'devops', 'data']);
    expect(response.body.options.country).toMatchObject({ value: 'IN', label: 'India' });
  });

  it('a new user is not set up until they save, and saving changes only their own profile', async () => {
    expect((await request(app.getHttpServer()).get('/profile').set(TEST_USER_HEADER, 'user-b')).body).toMatchObject({ roles: [], onboarded: false });
    const saved = await request(app.getHttpServer()).put('/profile').set(TEST_USER_HEADER, 'user-b')
      .send({ roles: ['frontend', 'mobile', 'frontend'], seniority: 'junior', workModes: ['india'] }).expect(200);
    expect(saved.body).toMatchObject({ roles: ['frontend', 'mobile'], seniority: 'junior', workModes: ['india'], onboarded: true });
    expect((await request(app.getHttpServer()).get('/profile')).body).toMatchObject({ roles: ['node-backend'], seniority: 'senior' });
  });

  it('refuses an empty or unknown choice, and says what is wrong', async () => {
    const response = await request(app.getHttpServer()).put('/profile').send({ roles: [], seniority: 'guru', workModes: ['mars'] }).expect(400);
    expect(response.body.message).toEqual(['Choose at least one role.', 'Unknown place to work: mars.', 'Choose your experience level.']);
    expect((await request(app.getHttpServer()).get('/profile')).body.roles).toEqual(['node-backend']);
  });
});
