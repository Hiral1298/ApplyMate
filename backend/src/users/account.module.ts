import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ResumesModule } from '../resumes/resumes.module.js';
import { VideoQaModule } from '../video-qa/video-qa.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';

@Module({
  imports: [AiModule, ResumesModule, VideoQaModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
