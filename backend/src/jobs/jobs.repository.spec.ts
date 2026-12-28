import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { JobsRepository } from './jobs.repository.js';

describe('JobsRepository', () => {
  let repository: JobsRepository;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JobsRepository,
        {
          provide: PrismaService,
          useValue: {
            job: {
              findUnique: vi.fn(),
              create: vi.fn(),
              upsert: vi.fn(),
              count: vi.fn(),
            },
            $queryRaw: vi.fn(),
          },
        },
      ],
    }).compile();

    repository = module.get(JobsRepository);
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });
});
