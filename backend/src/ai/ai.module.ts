import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { AiQueue } from './ai.queue.js';
import { AiController } from './ai.controller.js';
import { OllamaLlmService } from './ollama.service.js';
import { MatchService } from './match.service.js';
import { MatchController } from './match.controller.js';

@Module({
  imports: [JobsModule],
  controllers: [AiController, MatchController],
  providers: [AiQueue, OllamaLlmService, MatchService],
  exports: [AiQueue, OllamaLlmService, MatchService],
})
export class AiModule {}
