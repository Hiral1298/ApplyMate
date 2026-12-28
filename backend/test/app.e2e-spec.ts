import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { RefreshService } from './../src/sources/refresh/refresh.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  const saved = { ...process.env };

  // Route results only; sign-in is tested in auth.e2e-spec.ts.
  afterEach(() => { process.env = { ...saved }; });

  beforeEach(async () => {
    process.env.AUTH_MODE = 'off';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(RefreshService)
      .useValue({
        refresh: vi.fn(async () => ({
          sources: {
            himalayas: { new: 2, updated: 1, failed: 0 },
            arbeitnow: { new: 0, updated: 0, failed: 1 },
          },
        })),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok', database: 'connected' });
  });

  it('/sources/refresh (POST)', () => {
    return request(app.getHttpServer())
      .post('/sources/refresh')
      .expect(201)
      .expect({
        sources: {
          himalayas: { new: 2, updated: 1, failed: 0 },
          arbeitnow: { new: 0, updated: 0, failed: 1 },
        },
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
