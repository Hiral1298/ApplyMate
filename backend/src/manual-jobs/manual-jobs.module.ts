import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { ManualJobExtractor } from './manual-job-extractor.js';
import { ManualJobsController } from './manual-jobs.controller.js';
import { ManualJobsService } from './manual-jobs.service.js';

@Module({
  imports: [AiModule, JobsModule],
  controllers: [ManualJobsController],
  providers: [ManualJobExtractor, ManualJobsService],
  exports: [ManualJobsService],
})
export class ManualJobsModule {}
