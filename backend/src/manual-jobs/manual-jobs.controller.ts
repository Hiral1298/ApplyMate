import { Body, Controller, Post } from '@nestjs/common';
import { parseBody as parse } from '../common/zod-body.js';
import { ManualJobExtractor } from './manual-job-extractor.js';
import { ManualJobsService } from './manual-jobs.service.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { ExtractRequestSchema, SaveManualJobSchema } from './manual-jobs.schemas.js';

/** Jobs pasted by hand (LinkedIn, Naukri, Bayt...). Links are stored, never fetched. */
@Controller('manual-jobs')
export class ManualJobsController {
  constructor(private readonly extractor: ManualJobExtractor, private readonly manualJobs: ManualJobsService) {}

  @Post('extract')
  async extract(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const input = parse(ExtractRequestSchema, body);
    return { ...(await this.extractor.extract(input.text, user.id)), link: input.link ?? null };
  }

  @Post()
  save(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.manualJobs.save(user.id, parse(SaveManualJobSchema, body));
  }
}
