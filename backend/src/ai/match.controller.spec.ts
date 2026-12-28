import { Test, TestingModule } from '@nestjs/testing';
import { AiQueue } from './ai.queue.js';
import { MatchController } from './match.controller.js';
import { MatchService } from './match.service.js';

describe('MatchController', () => {
  it('returns the score result instead of an empty queue return', async () => {
    const matches = {
      status: vi.fn(),
      scoreJob: vi.fn(async () => ({ status: 'ok', score: 82, matchedSkills: ['NestJS'], missingSkills: ['Kubernetes'], reason: 'Strong match' })),
    };
    const queue = {
      enqueue: vi.fn(async (_name: string, task: () => Promise<unknown>) => task()),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MatchController],
      providers: [
        { provide: MatchService, useValue: matches },
        { provide: AiQueue, useValue: queue },
      ],
    }).compile();

    const controller = module.get(MatchController);
    await expect(controller.score({ id: 'local', email: 'local@applymate.local' }, 'job-1')).resolves.toMatchObject({ status: 'ok', score: 82 });
  });
});
