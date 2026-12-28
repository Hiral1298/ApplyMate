import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller.js';
import { JobsRepository } from './jobs.repository.js';
import { JobsService } from './jobs.service.js';
import { EligibilityTrustService } from './eligibility-trust.service.js';
import { DuplicatesService } from './duplicates.service.js';

@Module({
  controllers: [JobsController],
  providers: [JobsRepository, JobsService, EligibilityTrustService, DuplicatesService],
  exports: [JobsRepository, JobsService, EligibilityTrustService, DuplicatesService],
})
export class JobsModule {}
